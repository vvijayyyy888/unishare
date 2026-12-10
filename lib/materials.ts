import type { SupabaseClient } from "@supabase/supabase-js";
import { isMaterialType } from "./constants";
import { isMaterialLanguage, isTerm, searchWords, textKey } from "./courses";
import { hasPreview, previewPathFor, previewStateOf } from "./file-preview";
import { fileTypeOf } from "./file-types";
import { requestSearchEmbedding } from "./search-embedding-request";
import type { Database } from "./supabase/database.types";
import {
  SECTORS,
  type DateFilter,
  type Material,
  type MaterialFile,
  type MaterialFilters,
  type MaterialLanguage,
  type Visibility,
  type Profile,
  type Sector,
  type Term,
  type UploaderRole,
} from "./types";

// Data access for materials, shared by browser and server Supabase clients.

type Client = SupabaseClient<Database>;

export const BUCKET = "documents";
export const PAGE_SIZE = 24;
/** Cap stored text so one huge PDF can't bloat the table. */
const MAX_TEXT_CHARS = 500_000;

const BASE_CARD_COLUMNS =
  "id, title, course, sector, material_type, description, file_path, file_name, file_size, uploader_id, created_at, visibility, uploader:profiles!inner(full_name, role)";
/** Columns from add_courses.sql. */
const COURSE_COLUMNS = "university_id, course_id, professor_name, academic_year, term, language";
/**
 * The columns a card needs, newest first. Columns added by later migrations
 * (add_courses.sql, add_material_university.sql, add_moderation.sql) are
 * dropped one step at a time when the database doesn't have them yet, so the
 * app keeps working, and keeps hiding moderated materials, before every
 * migration is run.
 */
const COLUMN_LEVELS = [
  // search_key (add_browse_search.sql) is only used to filter, so this level selects the same columns as the next.
  { columns: `${BASE_CARD_COLUMNS}, moderation_status, moderation_reason, university, ${COURSE_COLUMNS}`, moderation: true, university: true, courses: true, searchKey: true },
  { columns: `${BASE_CARD_COLUMNS}, moderation_status, moderation_reason, university, ${COURSE_COLUMNS}`, moderation: true, university: true, courses: true, searchKey: false },
  { columns: `${BASE_CARD_COLUMNS}, moderation_status, moderation_reason, university`, moderation: true, university: true, courses: false, searchKey: false },
  { columns: `${BASE_CARD_COLUMNS}, moderation_status, moderation_reason`, moderation: true, university: false, courses: false, searchKey: false },
  { columns: BASE_CARD_COLUMNS, moderation: false, university: false, courses: false, searchKey: false },
] as const;
type ColumnLevel = (typeof COLUMN_LEVELS)[number];

const LATER_COLUMNS = /moderation_|university|course_id|professor_|academic_year|term|language|search_key/;
const missingColumn = (error: { code?: string; message: string } | null) =>
  !!error && (error.code === "42703" || error.code === "PGRST204") && LATER_COLUMNS.test(error.message);

/** Run a query at each column level until the database has all its columns. */
async function withColumns<R extends { error: { code?: string; message: string } | null }>(run: (level: ColumnLevel) => PromiseLike<R>): Promise<R> {
  let result = await run(COLUMN_LEVELS[0]);
  for (const level of COLUMN_LEVELS.slice(1)) {
    if (!missingColumn(result.error)) break;
    result = await run(level);
  }
  return result;
}

/** A value for an exact, case-insensitive `ilike` match: % and _ must not act as wildcards. */
const exactIlike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

interface MaterialRow {
  id: string;
  title: string;
  course: string | null;
  sector: string;
  material_type: string;
  description: string;
  file_path: string;
  visibility?: string;
  moderation_status?: string;
  moderation_reason?: string | null;
  university?: string | null;
  university_id?: string | null;
  course_id?: string | null;
  professor_name?: string | null;
  academic_year?: number | null;
  term?: string | null;
  language?: string | null;
  file_name: string;
  file_size: number;
  uploader_id: string;
  created_at: string;
  extracted_text?: string;
  uploader: { full_name: string; role: UploaderRole } | null;
}

export { fileTypeOf, MAX_FILE_BYTES } from "./file-types";
export { MAX_TEXT_CHARS };

function toMaterial(row: MaterialRow): Material {
  return {
    id: row.id,
    title: row.title,
    course: row.course ?? undefined,
    courseId: row.course_id ?? undefined,
    university: row.university ?? undefined,
    universityId: row.university_id ?? undefined,
    professorName: row.professor_name ?? undefined,
    academicYear: row.academic_year ?? undefined,
    term: isTerm(row.term) ? row.term : undefined,
    language: isMaterialLanguage(row.language) ? row.language : undefined,
    sector: (SECTORS as readonly string[]).includes(row.sector) ? (row.sector as Sector) : "Humanities",
    materialType: isMaterialType(row.material_type) ? row.material_type : "Other",
    role: row.uploader?.role ?? "student",
    uploaderId: row.uploader_id,
    uploaderName: row.uploader?.full_name || "UniShare member",
    description: row.description,
    uploadedAt: row.created_at,
    sizeBytes: row.file_size,
    fileName: row.file_name,
    fileType: fileTypeOf(row.file_name) ?? "txt",
    filePath: row.file_path,
    visibility: row.visibility === "private" ? "private" : "public",
    moderationStatus: row.moderation_status === "hidden" || row.moderation_status === "removed" ? row.moderation_status : "active",
    moderationReason: row.moderation_reason ?? undefined,
    content: row.extracted_text ?? "",
  };
}

export const DATE_WINDOW_MS: Record<DateFilter, number | null> = {
  any: null,
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

/**
 * Turn free text into a prefix-matching tsquery: "big o nota" → "big:* & nota:*".
 * Only letters and digits survive, so user input can't inject tsquery syntax.
 */
function toPrefixQuery(text: string): string | null {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter((w) => w.length > 1) ?? [];
  return words.length ? words.map((w) => `${w}:*`).join(" & ") : null;
}

/** Whose materials a search covers. Filtering happens in the database, so counts and paging stay right. */
export type MaterialScope =
  | { kind: "everyone" }
  /** Everyone except this user (Browse, when signed in). */
  | { kind: "exceptUploader"; uploaderId: string }
  /** Only this user's materials (My uploads). */
  | { kind: "uploader"; uploaderId: string };

/** The materials query with every filter applied. All filtering, sorting and paging happen in the database. */
function filteredQuery(supabase: Client, filters: MaterialFilters, scope: MaterialScope, level: ColumnLevel, countOnly: boolean) {
  const { moderation, university, courses } = level;
  let query = supabase.from("materials").select(level.columns, { count: "exact", head: countOnly });
  // Shared lists only ever show public, active materials (the database also hides other
  // people's private, hidden and removed ones; this keeps your own out of Browse and Books too).
  if (scope.kind !== "uploader") {
    query = query.eq("visibility", "public");
    if (moderation) query = query.eq("moderation_status", "active");
  }
  if (scope.kind === "exceptUploader") query = query.neq("uploader_id", scope.uploaderId);
  if (scope.kind === "uploader") {
    query = query.eq("uploader_id", scope.uploaderId);
    if (filters.visibility !== "all") query = query.eq("visibility", filters.visibility);
  }

  // Text: every word must be in the title, course, professor or description, ignoring case,
  // spaces and punctuation ("자료", "data str", "cs 201"). Before add_browse_search.sql: full-text search.
  if (level.searchKey) {
    for (const word of searchWords(filters.query)) query = query.like("search_key", `%${word}%`);
  } else {
    const tsquery = toPrefixQuery(filters.query);
    if (tsquery) query = query.textSearch("search", tsquery, { config: "english" });
  }
  if (filters.sector !== "all") query = query.eq("sector", filters.sector);
  if (filters.materialType !== "all") query = query.eq("material_type", filters.materialType);
  if (university && filters.university !== "all") query = query.ilike("university", exactIlike(filters.university));
  if (courses) {
    if (filters.universityId) query = query.eq("university_id", filters.universityId);
    if (filters.courseId) query = query.eq("course_id", filters.courseId);
    if (filters.professor && textKey(filters.professor)) query = query.eq("professor_key", textKey(filters.professor));
    if (filters.year) query = query.eq("academic_year", filters.year);
    if (filters.term) query = query.eq("term", filters.term);
    if (filters.language) query = query.eq("language", filters.language);
  }
  if (filters.role !== "all") query = query.eq("uploader.role", filters.role);
  const window = DATE_WINDOW_MS[filters.date];
  if (window) query = query.gte("created_at", new Date(Date.now() - window).toISOString());
  return query;
}

export async function searchMaterials(
  supabase: Client,
  filters: MaterialFilters,
  offset = 0,
  scope: MaterialScope = { kind: "everyone" },
): Promise<{ materials: Material[]; total: number }> {
  const { data, error, count } = await withColumns((level) =>
    filteredQuery(supabase, filters, scope, level, false)
      .order("created_at", { ascending: filters.sort === "oldest" })
      .range(offset, offset + PAGE_SIZE - 1),
  );
  if (error) throw dbError(error);
  return { materials: (data as unknown as MaterialRow[]).map(toMaterial), total: count ?? 0 };
}

/** Extra conditions on top of the filters and the scope, for Browse's meaning search (lib/browse-semantic.ts). */
export type Narrowing =
  | { ids: string[] }
  /** A title, professor or course written exactly like this (textKey of what was typed). */
  | { exactTitle: string }
  | { exactProfessor: string }
  | { courseIds: string[] };

/** The materials Browse would show for these filters and this scope that also meet `narrowing`, newest first. */
export async function narrowedMaterials(supabase: Client, filters: MaterialFilters, scope: MaterialScope, narrowing: Narrowing): Promise<Material[]> {
  const { data, error } = await withColumns((level) => {
    let query = filteredQuery(supabase, filters, scope, level, false);
    if ("ids" in narrowing) query = query.in("id", narrowing.ids);
    // search_key starts "|title|" (add_browse_search.sql); a textKey has no characters LIKE treats specially.
    else if ("exactTitle" in narrowing) query = query.like("search_key", `|${narrowing.exactTitle}|%`);
    else if ("exactProfessor" in narrowing) query = query.eq("professor_key", narrowing.exactProfessor);
    else query = query.in("course_id", narrowing.courseIds);
    return query.order("created_at", { ascending: filters.sort === "oldest" }).limit(PAGE_SIZE);
  });
  if (error) throw dbError(error);
  return (data as unknown as MaterialRow[]).map(toMaterial);
}

/** How many materials match, without loading them (e.g. "remove this filter: 12 results"). */
export async function countMaterials(supabase: Client, filters: MaterialFilters, scope: MaterialScope = { kind: "everyone" }): Promise<number> {
  const { error, count } = await withColumns((level) => filteredQuery(supabase, filters, scope, level, true));
  if (error) throw dbError(error);
  return count ?? 0;
}

/** Turn setup problems into instructions; pass other errors through with context. */
export function dbError(error: { message: string; code?: string }, context?: string): Error {
  const msg = error.message ?? "";
  if (/invalid api key|invalid compact jws|jwserror/i.test(msg))
    return new Error(
      "Supabase rejected the API key. Check NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local, then restart the dev server.",
    );
  // A material type the database's check constraint doesn't allow yet (e.g. Book before its migration).
  if (error.code === "23514" && /material_type/.test(msg))
    return new Error(
      "The database doesn't accept this material type yet. Run supabase/migrations/add_book_type.sql in the Supabase SQL Editor.",
    );
  // The visibility column is missing.
  if (/visibility/i.test(msg) && (error.code === "42703" || error.code === "PGRST204" || /does not exist|could not find/i.test(msg)))
    return new Error("The database needs an update for Public / Private materials. Run supabase/migrations/add_visibility.sql in the Supabase SQL Editor.");
  // The material_type column itself is missing.
  if (error.code === "42703" || error.code === "PGRST204" || /material_type.*(does not exist|could not find)|(could not find).*material_type/i.test(msg))
    return new Error(
      "The database needs an update. Run supabase/migrations/add_material_type.sql in the Supabase SQL Editor.",
    );
  if (error.code === "PGRST205" || error.code === "42P01" || /could not find the table|does not exist/i.test(msg))
    return new Error("The database isn't set up yet. Run supabase/schema.sql in the Supabase SQL Editor.");
  if (/bucket not found/i.test(msg))
    return new Error("The \"documents\" storage bucket is missing. Run supabase/schema.sql in the Supabase SQL Editor.");
  if (/row-level security|violates row-level/i.test(msg))
    return new Error("You don't have permission to do that. Try logging out and back in.");
  return new Error(context ? `${context}: ${msg}` : msg);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getMaterial(supabase: Client, id: string): Promise<Material | null> {
  if (!UUID.test(id)) return null;
  const { data, error } = await withColumns((level) =>
    supabase.from("materials").select(`${level.columns}, extracted_text`).eq("id", id).maybeSingle(),
  );
  if (error) throw dbError(error);
  return data ? toMaterial(data as unknown as MaterialRow) : null;
}

/**
 * The materials in the signed-in user's Library, by material id. A material
 * the user can no longer see (made private, hidden or removed) maps to null,
 * so the Library can show it as "no longer available" without its content.
 */
export async function getLibraryMaterials(supabase: Client): Promise<Map<string, Material | null>> {
  const { data, error } = await withColumns((level) =>
    supabase.from("library_items").select(`material_id, material:materials(${level.columns})`).limit(2000),
  );
  if (error) throw dbError(error);
  const rows = (data ?? []) as unknown as { material_id: string; material: MaterialRow | null }[];
  return new Map(rows.map((r) => [r.material_id, r.material ? toMaterial(r.material) : null]));
}

// ---- The short lists on Home ----

/** The newest saves in the signed-in user's Library that they can still see. */
export async function getRecentlySaved(supabase: Client, limit: number): Promise<Material[]> {
  const { data, error } = await withColumns((level) =>
    // Some extra rows: a saved material that is no longer visible comes back empty.
    supabase.from("library_items").select(`material:materials(${level.columns})`).order("created_at", { ascending: false }).limit(limit * 3),
  );
  if (error) throw dbError(error);
  const rows = (data ?? []) as unknown as { material: MaterialRow | null }[];
  return rows.flatMap((r) => (r.material ? [toMaterial(r.material)] : [])).slice(0, limit);
}

/** A user's own newest uploads, public and private. */
export async function getRecentUploads(supabase: Client, uploaderId: string, limit: number): Promise<Material[]> {
  const { data, error } = await withColumns((level) =>
    supabase.from("materials").select(level.columns).eq("uploader_id", uploaderId).order("created_at", { ascending: false }).limit(limit),
  );
  if (error) throw dbError(error);
  return (data as unknown as MaterialRow[]).map(toMaterial);
}

/** These materials, in the order given. Ones the viewer can't see (deleted, private, hidden) are left out. */
export async function getMaterialsByIds(supabase: Client, ids: string[]): Promise<Material[]> {
  if (!ids.length) return [];
  const { data, error } = await withColumns((level) => supabase.from("materials").select(level.columns).in("id", ids));
  if (error) throw dbError(error);
  const found = new Map((data as unknown as MaterialRow[]).map((row) => [row.id, toMaterial(row)]));
  return ids.flatMap((id) => found.get(id) ?? []);
}

/** Make several materials public or private at once. Only their uploader can (Row Level Security). */
export async function setMaterialsVisibility(supabase: Client, ids: string[], visibility: Visibility) {
  if (!ids.length) return;
  const { data, error } = await supabase.from("materials").update({ visibility }).in("id", ids).select("id");
  if (error) throw dbError(error);
  // Browse's meaning search keeps only what is public.
  for (const row of data ?? []) requestSearchEmbedding(row.id);
  if ((data?.length ?? 0) < ids.length) throw new Error("Some materials couldn't be changed. You can only change your own.");
}

export interface MaterialDetailsChanges {
  title: string;
  sector: Sector;
  materialType: string;
  description: string;
  /** A university from the list; null for none. */
  universityId: string | null;
  /** Its name, saved as text when the database has no university links yet. */
  university: string;
  /**
   * A course from the list, null for "Not for a specific course", or undefined to
   * leave the course as it is (free text typed before courses existed).
   */
  courseId: string | null | undefined;
  /** The course as shown, saved as text when the database has no course links yet. */
  course: string;
  professorName: string;
  academicYear: number | null;
  term: Term | null;
  /** Null: detect from the text. */
  language: MaterialLanguage | null;
}

/** Edit a material's details after uploading. Only its uploader can (Row Level Security). */
export async function updateMaterialDetails(supabase: Client, id: string, changes: MaterialDetailsChanges) {
  const base = {
    title: changes.title.trim(),
    sector: changes.sector,
    material_type: changes.materialType,
    description: changes.description.trim(),
  };
  const university = changes.university.replace(/\s+/g, " ").trim() || null;
  const linked = {
    ...base,
    university_id: changes.universityId,
    // Without a link the name is kept as text (the database links it when it can).
    ...(changes.universityId ? {} : { university }),
    ...(changes.courseId === undefined ? {} : { course_id: changes.courseId, ...(changes.courseId ? {} : { course: null }) }),
    professor_name: changes.professorName.trim() || null,
    academic_year: changes.academicYear,
    term: changes.term,
    language: changes.language,
  };
  let { data, error } = await supabase.from("materials").update(linked).eq("id", id).select("id");
  // Before add_courses.sql: the course and university as text, without the new fields.
  if (missingColumn(error) && !/moderation_/.test(error!.message)) {
    const course = changes.courseId === undefined ? {} : { course: changes.course.trim() || null };
    ({ data, error } = await supabase.from("materials").update({ ...base, ...course, university }).eq("id", id).select("id"));
    // Before add_material_university.sql there's no university column either.
    if (missingColumn(error)) ({ data, error } = await supabase.from("materials").update({ ...base, ...course }).eq("id", id).select("id"));
  }
  if (error) throw dbError(error);
  if (!data?.length) throw new Error("You can only edit your own materials.");
  requestSearchEmbedding(id);
}

/** How many materials a user has uploaded in total. */
export async function countMaterialsByUploader(supabase: Client, uploaderId: string): Promise<number> {
  const { count, error } = await supabase
    .from("materials")
    .select("id", { count: "exact", head: true })
    .eq("uploader_id", uploaderId);
  if (error) throw dbError(error);
  return count ?? 0;
}

/**
 * Link to one of a material's files. The bucket is private: this app route
 * checks the visitor may read the material, then redirects to a short-lived
 * signed URL. `index` is the file's position (0 for single-file materials).
 */
export function materialFileUrl(materialId: string, index = 0, { download = false } = {}): string {
  return `/api/materials/${materialId}/file?i=${index}${download ? "&download=1" : ""}`;
}

/** Make a material public or private. Only its uploader can (Row Level Security). */
export async function setMaterialVisibility(supabase: Client, id: string, visibility: Visibility) {
  const { data, error } = await supabase.from("materials").update({ visibility }).eq("id", id).select("id");
  if (error) throw dbError(error);
  if (!data?.length) throw new Error("You can only change the visibility of your own materials.");
  requestSearchEmbedding(id);
}

/**
 * The files of a material, in order. Materials uploaded before multi-file
 * support (or before add_material_files.sql is run) have none: the caller then
 * shows the material's single original file.
 */
export async function getMaterialFiles(supabase: Client, materialId: string): Promise<MaterialFile[]> {
  const base = "id, file_name, file_type, file_path, size_bytes, extracted_text";
  let result = await supabase
    .from("material_files")
    .select(`${base}, preview_pdf_path, preview_status, preview_error, preview_updated_at`)
    .eq("material_id", materialId)
    .order("sort_order");
  // Before add_file_previews.sql: the same files, without previews.
  if (result.error && (result.error.code === "42703" || /preview_/.test(result.error.message))) {
    result = (await supabase.from("material_files").select(base).eq("material_id", materialId).order("sort_order")) as typeof result;
  }
  const { data, error } = result;
  if (error) {
    if (error.code !== "PGRST205" && error.code !== "42P01") console.error("[materials] couldn't load files", error);
    return [];
  }
  return data.flatMap((row, index) => {
    const type = fileTypeOf(row.file_name);
    if (!type || type === "zip") return [];
    const hasPreviewColumns = "preview_status" in row;
    return [
      {
        id: row.id,
        name: row.file_name,
        type,
        path: row.file_path,
        sizeBytes: row.size_bytes,
        url: materialFileUrl(materialId, index),
        text: row.extracted_text,
        preview: hasPreview(type) ? (hasPreviewColumns ? previewStateOf(row) : { status: "none" as const }) : undefined,
      },
    ];
  });
}

export async function deleteMaterial(supabase: Client, material: Pick<Material, "id" | "filePath">) {
  // Collect every stored file first: deleting the material also deletes its file rows.
  let { data: files } = await supabase.from("material_files").select("file_path, preview_pdf_path").eq("material_id", material.id);
  if (!files) {
    const { data } = await supabase.from("material_files").select("file_path").eq("material_id", material.id);
    files = (data ?? []).map((f) => ({ ...f, preview_pdf_path: null }));
  }
  const { error } = await supabase.from("materials").delete().eq("id", material.id);
  if (error) throw dbError(error);
  // Row is gone; a failed file cleanup only leaves an unreachable object behind.
  // Previews of Office files are removed too (they sit next to the originals; one
  // may also exist from a conversion that finished after its row was gone).
  const originals = [material.filePath, ...files.map((f) => f.file_path)];
  const previews = [
    ...files.flatMap((f) => (f.preview_pdf_path ? [f.preview_pdf_path] : [])),
    ...originals.filter((p) => hasPreview(fileTypeOf(p) ?? "")).map(previewPathFor),
  ];
  const paths = [...new Set([...originals, ...previews])];
  const { error: storageError } = await supabase.storage.from(BUCKET).remove(paths);
  if (storageError) console.warn("Could not delete stored file:", storageError.message);
}

// ---- Profiles ----

export async function getProfile(supabase: Client, id: string): Promise<Profile | null> {
  // Only the public profile columns: the moderation flags aren't readable by clients.
  const linked = await supabase
    .from("profiles")
    .select("id, full_name, role, university, university_id, created_at, linked_university:universities(name_ko)")
    .eq("id", id)
    .maybeSingle();
  let row: { id: string; full_name: string; role: UploaderRole; university: string | null; created_at: string; university_id?: string | null; linked_university?: { name_ko: string | null } | null } | null =
    linked.data as typeof row;
  let error = linked.error;
  // Before add_courses.sql: no university link.
  if (error && (error.code === "42703" || error.code === "PGRST200" || /university_id|universities/.test(error.message))) {
    ({ data: row, error } = await supabase.from("profiles").select("id, full_name, role, university, created_at").eq("id", id).maybeSingle());
  }
  if (error) throw dbError(error);
  return row
    ? {
        id: row.id,
        fullName: row.full_name,
        role: row.role,
        university: row.university ?? "",
        universityId: row.university_id ?? null,
        universityNameKo: row.linked_university?.name_ko ?? null,
        createdAt: row.created_at,
      }
    : null;
}

export async function updateProfile(
  supabase: Client,
  id: string,
  changes: { fullName: string; role: UploaderRole; universityId: string | null; university: string },
) {
  const base = { full_name: changes.fullName, role: changes.role };
  const university = changes.university.trim() || null;
  let { error } = await supabase
    .from("profiles")
    .update({ ...base, university_id: changes.universityId, ...(changes.universityId ? {} : { university }) })
    .eq("id", id);
  // Before add_courses.sql: the university as text.
  if (error && (error.code === "42703" || error.code === "PGRST204") && /university_id/.test(error.message)) {
    ({ error } = await supabase.from("profiles").update({ ...base, university }).eq("id", id));
  }
  if (error) throw dbError(error);
}
