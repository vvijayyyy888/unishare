import { isMaterialType } from "./constants";
import { isMaterialLanguage, isTerm } from "./courses";
import { SECTORS, type MaterialFilters, type MaterialLanguage, type MaterialType, type Sector, type SortOrder, type Term, type UploaderRole } from "./types";

// Browse's filters live in the URL, so a filtered view can be shared and the
// back button works: /browse?q=stack&uni=<id>&course=<id>&prof=Kim%20Minsu&year=2026
// &term=fall&type=Lecture&lang=ko&sector=Law&by=professor&date=7d&sort=oldest.
// Only what's set is written; with nothing set the URL stays clean.

export type UploadWindow = "24h" | "7d" | "30d";

export interface BrowseFilters {
  query: string;
  /** Null: every university. */
  universityId: string | null;
  courseId: string | null;
  /** A professor's name as shown (matched ignoring case, spaces and punctuation). */
  professor: string | null;
  year: number | null;
  term: Term | null;
  materialType: MaterialType | null;
  language: MaterialLanguage | null;
  sector: Sector | null;
  role: UploaderRole | null;
  date: UploadWindow | null;
  sort: SortOrder;
}

export interface BrowseDefaults {
  /** The signed-in user's university: Browse starts there. */
  universityId: string | null;
  /** Books: always this type (its filter isn't shown). */
  lockedType?: MaterialType;
}

/** The filters that can be cleared one by one (chips, "remove a filter"). */
export type FilterKey = Exclude<keyof BrowseFilters, "sort">;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WINDOWS: UploadWindow[] = ["24h", "7d", "30d"];
export const UPLOAD_WINDOW_LABEL: Record<UploadWindow, string> = { "24h": "Last 24 hours", "7d": "Last 7 days", "30d": "Last 30 days" };

/** No filters at all (every university). */
export function noFilters(): BrowseFilters {
  return {
    query: "",
    universityId: null,
    courseId: null,
    professor: null,
    year: null,
    term: null,
    materialType: null,
    language: null,
    sector: null,
    role: null,
    date: null,
    sort: "newest",
  };
}

/** What Browse shows before anything is chosen: the user's university. */
export function defaultFilters(defaults: BrowseDefaults): BrowseFilters {
  return { ...noFilters(), universityId: defaults.universityId };
}

/**
 * Every query parameter Browse reads (keep in step with readBrowseFilters below; a
 * unit test checks). Browse used to live at /, so proxy.ts sends old /?… links that
 * carry any of these to /browse with the same query. "university" is the old name
 * of the University filter.
 */
export const BROWSE_PARAMS = ["q", "uni", "course", "prof", "year", "term", "type", "lang", "sector", "by", "date", "sort", "university"] as const;

/**
 * The filters in a URL. Without `uni` Browse is on the user's university
 * (unless a course is chosen: it has its own); `uni=all` is every university.
 */
export function readBrowseFilters(params: URLSearchParams, defaults: BrowseDefaults): BrowseFilters {
  const get = (key: string) => params.get(key)?.trim() || null;
  const courseId = UUID.test(get("course") ?? "") ? get("course") : null;
  const uni = get("uni");
  const year = Number(get("year"));
  const type = get("type");
  const sector = get("sector");
  const role = get("by");
  const date = get("date");
  return {
    query: (params.get("q") ?? "").slice(0, 200),
    universityId: uni === "all" ? null : uni && UUID.test(uni) ? uni : courseId ? null : defaults.universityId,
    courseId,
    professor: get("prof")?.slice(0, 80) ?? null,
    year: Number.isInteger(year) && year >= 1980 && year <= 2100 ? year : null,
    term: isTerm(get("term")) ? (get("term") as Term) : null,
    materialType: defaults.lockedType ?? (isMaterialType(type) ? type : null),
    language: isMaterialLanguage(get("lang")) ? (get("lang") as MaterialLanguage) : null,
    sector: (SECTORS as readonly string[]).includes(sector ?? "") ? (sector as Sector) : null,
    role: role === "student" || role === "professor" ? role : null,
    date: WINDOWS.includes(date as UploadWindow) ? (date as UploadWindow) : null,
    sort: get("sort") === "oldest" ? "oldest" : "newest",
  };
}

/**
 * The URL query for filters ("" when they're Browse's defaults). The university
 * is written whenever anything else is set, so a shared link shows the same one.
 */
export function browseQueryString(f: BrowseFilters, defaults: BrowseDefaults): string {
  const rest = new URLSearchParams();
  if (f.query.trim()) rest.set("q", f.query.trim());
  if (f.courseId) rest.set("course", f.courseId);
  if (f.professor) rest.set("prof", f.professor);
  if (f.year) rest.set("year", String(f.year));
  if (f.term) rest.set("term", f.term);
  if (f.materialType && !defaults.lockedType) rest.set("type", f.materialType);
  if (f.language) rest.set("lang", f.language);
  if (f.sector) rest.set("sector", f.sector);
  if (f.role) rest.set("by", f.role);
  if (f.date) rest.set("date", f.date);
  if (f.sort !== "newest") rest.set("sort", f.sort);

  const out = new URLSearchParams();
  const uni = f.universityId ?? "all";
  const isDefault = uni === (defaults.universityId ?? "all");
  if (!isDefault || (rest.toString() !== "" && uni !== "all")) out.set("uni", uni);
  for (const [key, value] of rest) out.append(key, value);
  const qs = out.toString();
  return qs ? `?${qs}` : "";
}

/** The filters that are set, in display order (the university is left out while a course is chosen: the course shows it). */
export function activeFilterKeys(f: BrowseFilters, defaults: BrowseDefaults): FilterKey[] {
  const keys: FilterKey[] = [];
  if (f.query.trim()) keys.push("query");
  if (f.universityId && !f.courseId) keys.push("universityId");
  if (f.courseId) keys.push("courseId");
  if (f.professor) keys.push("professor");
  if (f.year) keys.push("year");
  if (f.term) keys.push("term");
  if (f.materialType && !defaults.lockedType) keys.push("materialType");
  if (f.language) keys.push("language");
  if (f.sector) keys.push("sector");
  if (f.role) keys.push("role");
  if (f.date) keys.push("date");
  return keys;
}

/** The filters without one of them. Removing the course keeps its university. */
export function withoutFilter(f: BrowseFilters, key: FilterKey): BrowseFilters {
  if (key === "query") return { ...f, query: "" };
  if (key === "universityId") return { ...f, universityId: null, courseId: null };
  return { ...f, [key]: null };
}

/** For the materials query (lib/materials.ts). */
export function toMaterialFilters(f: BrowseFilters, defaults: BrowseDefaults): MaterialFilters {
  return {
    query: f.query,
    sector: f.sector ?? "all",
    materialType: defaults.lockedType ?? f.materialType ?? "all",
    role: f.role ?? "all",
    date: f.date ?? "any",
    sort: f.sort,
    visibility: "all",
    university: "all",
    universityId: f.universityId,
    courseId: f.courseId,
    professor: f.professor,
    year: f.year,
    term: f.term,
    language: f.language,
  };
}

export const sameFilters = (a: BrowseFilters, b: BrowseFilters) => JSON.stringify(a) === JSON.stringify(b);
