import type { SupabaseClient } from "@supabase/supabase-js";
import { isMaterialType } from "./constants";
import { hasPreview, previewPathFor, previewStateOf } from "./file-preview";
import { fileTypeOf } from "./file-types";
import type { Database } from "./supabase/database.types";
import {
  SECTORS,
  type DateFilter,
  type Material,
  type MaterialFile,
  type MaterialFilters,
  type Visibility,
  type Profile,
  type Sector,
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
const CARD_COLUMNS = `${BASE_CARD_COLUMNS}, moderation_status, moderation_reason`;
const DETAIL_COLUMNS = `${CARD_COLUMNS}, extracted_text`;

/** The moderation columns don't exist until add_moderation.sql is run. */
const missingModeration = (error: { code?: string; message: string } | null) =>
  !!error && (error.code === "42703" || error.code === "PGRST204") && /moderation_/.test(error.message);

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

const DATE_WINDOW_MS: Record<DateFilter, number | null> = {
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

export async function searchMaterials(
  supabase: Client,
  filters: MaterialFilters,
  offset = 0,
  scope: MaterialScope = { kind: "everyone" },
): Promise<{ materials: Material[]; total: number }> {
  const run = async (columns: string, moderation: boolean) => {
    let query = supabase.from("materials").select(columns, { count: "exact" });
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

    const tsquery = toPrefixQuery(filters.query);
    if (tsquery) query = query.textSearch("search", tsquery, { config: "english" });
    if (filters.sector !== "all") query = query.eq("sector", filters.sector);
    if (filters.materialType !== "all") query = query.eq("material_type", filters.materialType);
    if (filters.role !== "all") query = query.eq("uploader.role", filters.role);
    const window = DATE_WINDOW_MS[filters.date];
    if (window) query = query.gte("created_at", new Date(Date.now() - window).toISOString());

    return query.order("created_at", { ascending: filters.sort === "oldest" }).range(offset, offset + PAGE_SIZE - 1);
  };

  let result = await run(CARD_COLUMNS, true);
  if (missingModeration(result.error)) result = await run(BASE_CARD_COLUMNS, false);
  const { data, error, count } = result;
  if (error) throw dbError(error);
  return { materials: (data as unknown as MaterialRow[]).map(toMaterial), total: count ?? 0 };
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
  let result = await supabase.from("materials").select(DETAIL_COLUMNS).eq("id", id).maybeSingle();
  if (missingModeration(result.error)) {
    result = (await supabase.from("materials").select(`${BASE_CARD_COLUMNS}, extracted_text`).eq("id", id).maybeSingle()) as typeof result;
  }
  const { data, error } = result;
  if (error) throw dbError(error);
  return data ? toMaterial(data as unknown as MaterialRow) : null;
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
  const { data, error } = await supabase.from("profiles").select("id, full_name, role, university, created_at").eq("id", id).maybeSingle();
  if (error) throw dbError(error);
  return data
    ? {
        id: data.id,
        fullName: data.full_name,
        role: data.role,
        university: data.university ?? "",
        createdAt: data.created_at,
      }
    : null;
}

export async function updateProfile(
  supabase: Client,
  id: string,
  changes: { fullName: string; role: UploaderRole; university: string },
) {
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: changes.fullName, role: changes.role, university: changes.university || null })
    .eq("id", id);
  if (error) throw dbError(error);
}
