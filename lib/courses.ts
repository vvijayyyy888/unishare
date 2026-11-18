import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, MaterialLanguage, Term } from "./supabase/database.types";

// Universities, courses and professors (add_courses.sql): labels, the academic
// calendar, and data access shared by the pickers, the upload form, Edit
// details and the profile page.

type Client = SupabaseClient<Database>;

export interface UniversityOption {
  id: string;
  /** English name (or the name as a user entered it). */
  name: string;
  nameKo: string | null;
  /** False: added by a user, not checked yet. */
  verified: boolean;
  /** Public materials from it (search results only). */
  materials?: number;
}

export interface CourseOption {
  id: string;
  universityId: string;
  code: string | null;
  name: string;
  nameKo: string | null;
  /** Public materials for it (search results only). */
  materials?: number;
}

/** A university as chosen in a picker. `id` is null for a name that isn't in the list yet (sign-up adds it). */
export interface UniversityChoice {
  id: string | null;
  name: string;
  nameKo?: string | null;
}

/** A material's course: one from the list, explicitly none, or free text typed before courses existed. */
export type CourseChoice =
  | { kind: "course"; course: CourseOption }
  | { kind: "none" }
  | { kind: "legacy"; label: string };

/** Both names when they differ: "Kyungsung University (경성대학교)". */
export function universityLabel(u: { name: string; nameKo?: string | null }): string {
  return u.nameKo && !sameText(u.nameKo, u.name) ? `${u.name} (${u.nameKo})` : u.name;
}

/** "CS201 · Data Structures (자료구조)" */
export function courseLabel(c: { code: string | null; name: string; nameKo?: string | null }): string {
  const base = c.code ? `${c.code} · ${c.name}` : c.name;
  return c.nameKo && !sameText(c.nameKo, c.name) ? `${base} (${c.nameKo})` : base;
}

export const NO_COURSE_LABEL = "Not for a specific course";

export function courseChoiceLabel(choice: CourseChoice | null): string {
  if (!choice) return "";
  if (choice.kind === "none") return NO_COURSE_LABEL;
  if (choice.kind === "legacy") return choice.label;
  return courseLabel(choice.course);
}

/**
 * Text for comparing names, as the database compares them (text_key, same
 * characters): lower case, without spaces or punctuation; "+" and "#" stay.
 * "CS-201" = "cs 201", "Week 4 — Sorting" = "week4sorting".
 */
export function textKey(value: string): string {
  return value
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\s!"$%&'()*,.\/:;<=>?@[\]\\^_`{|}~·・‧’‘“”„‟‹›«»「」『』〈〉《》〔〕【】〖〗（）［］｛｝＜＞、。，．：；！？／＼～…‥•′″ㆍ‐‑‒–—―-]+/g, "");
}

/**
 * The words of a search as keys, as the database matches them: "Data-Str 자료"
 * → ["data", "str", "자료"]. One-letter words are dropped when there are longer ones.
 */
export function searchWords(value: string): string[] {
  const words = value
    .normalize("NFC")
    .toLowerCase()
    .split(/[\s!"$%&'()*,.\/:;<=>?@[\]\\^_`{|}~·・‧’‘“”„‟‹›«»「」『』〈〉《》〔〕【】〖〗（）［］｛｝＜＞、。，．：；！？／＼～…‥•′″ㆍ‐‑‒–—―-]+/)
    .filter(Boolean)
    .slice(0, 8);
  const long = words.filter((w) => w.length > 1);
  return long.length ? long : words;
}

export const sameText = (a: string, b: string) => textKey(a) === textKey(b);

export const hasHangul = (value: string) => /[가-힣ㄱ-ㆎ]/.test(value);

/** Looks like a course code: "CS201", "cse 2010", "GEB-1101". */
export const looksLikeCourseCode = (value: string) => /^[A-Za-z]{1,6}[\s-]?\d{2,5}[A-Za-z]?$/.test(value.trim());

// ---- Academic calendar ----

export const TERMS: { value: Term; label: string; ko: string }[] = [
  { value: "spring", label: "Spring", ko: "1학기" },
  { value: "summer", label: "Summer", ko: "여름 계절학기" },
  { value: "fall", label: "Fall", ko: "2학기" },
  { value: "winter", label: "Winter", ko: "겨울 계절학기" },
];

export const termLabel = (term: Term) => TERMS.find((t) => t.value === term)?.label ?? term;

/** The term a date falls in, on the Korean calendar: Mar–Jun spring, Jul–Aug summer, Sep–Dec fall, Jan–Feb winter. */
export function termOf(date = new Date()): Term {
  const month = date.getMonth() + 1;
  if (month >= 3 && month <= 6) return "spring";
  if (month >= 7 && month <= 8) return "summer";
  if (month >= 9) return "fall";
  return "winter";
}

/** Years to choose from: next year back to 2000, newest first. */
export function yearOptions(now = new Date()): number[] {
  const last = now.getFullYear() + 1;
  return Array.from({ length: last - 2000 + 1 }, (_, i) => last - i);
}

/** "Spring 2026", "2026", or "" when neither is set. */
export function termYearLabel(term?: Term | null, year?: number | null): string {
  return [term ? termLabel(term) : null, year ?? null].filter(Boolean).join(" ");
}

export const LANGUAGES: { value: MaterialLanguage; label: string }[] = [
  { value: "ko", label: "Korean" },
  { value: "en", label: "English" },
  { value: "mixed", label: "Korean and English" },
  { value: "other", label: "Another language" },
];

export const languageLabel = (language: MaterialLanguage) => LANGUAGES.find((l) => l.value === language)?.label ?? language;

export const isTerm = (value: unknown): value is Term => TERMS.some((t) => t.value === value);
export const isMaterialLanguage = (value: unknown): value is MaterialLanguage => LANGUAGES.some((l) => l.value === value);

// ---- Data access ----

export const COURSES_MIGRATION = "supabase/migrations/add_courses.sql";

/** Errors in words; a missing table or function means the migration hasn't been run. */
function coursesError(error: { code?: string; message: string }, context: string): Error {
  if (["PGRST202", "PGRST205", "42P01", "42883"].includes(error.code ?? "") || /could not find|does not exist/i.test(error.message)) {
    return new Error(`Universities and courses need a database update: run ${COURSES_MIGRATION} in the Supabase SQL Editor.`);
  }
  if (error.code === "23514") return new Error(error.message);
  if (/row-level security|permission denied/i.test(error.message)) return new Error("You need to be logged in to do that.");
  return new Error(`${context}: ${error.message}`);
}

const toUniversity = (r: { id: string; name: string; name_ko: string | null; verified: boolean; materials?: number }): UniversityOption => ({
  id: r.id,
  name: r.name,
  nameKo: r.name_ko,
  verified: r.verified,
  materials: r.materials,
});

const toCourse = (r: { id: string; university_id: string; code: string | null; name: string; name_ko: string | null; materials?: number }): CourseOption => ({
  id: r.id,
  universityId: r.university_id,
  code: r.code,
  name: r.name,
  nameKo: r.name_ko,
  materials: r.materials,
});

export async function searchUniversities(supabase: Client, query: string, limit = 8): Promise<UniversityOption[]> {
  const { data, error } = await supabase.rpc("search_universities", { p_query: query, p_limit: limit });
  if (error) throw coursesError(error, "Couldn't search universities");
  return (data ?? []).map(toUniversity);
}

export async function getUniversity(supabase: Client, id: string): Promise<UniversityOption | null> {
  const { data, error } = await supabase.from("universities").select("id, name, name_ko, verified").eq("id", id).maybeSingle();
  if (error) throw coursesError(error, "Couldn't load the university");
  return data ? toUniversity(data) : null;
}

/** Add a university that isn't listed (unverified until an admin checks it). An existing one is returned instead of a duplicate. */
export async function addUniversity(supabase: Client, name: string, nameKo?: string): Promise<UniversityOption> {
  const { data, error } = await supabase
    .from("universities")
    .insert({ name: name.trim(), name_ko: nameKo?.trim() || null })
    .select("id, name, name_ko, verified")
    .single();
  if (!error) return toUniversity(data);
  if (error.code === "23505") {
    const [existing] = await searchUniversities(supabase, nameKo?.trim() || name, 1);
    if (existing) return existing;
  }
  throw coursesError(error, "Couldn't add the university");
}

export async function searchCourses(supabase: Client, universityId: string, query: string, limit = 10): Promise<CourseOption[]> {
  const { data, error } = await supabase.rpc("search_courses", { p_university: universityId, p_query: query, p_limit: limit });
  if (error) throw coursesError(error, "Couldn't search courses");
  return (data ?? []).map(toCourse);
}

export async function getCourse(supabase: Client, id: string): Promise<CourseOption | null> {
  const { data, error } = await supabase.from("courses").select("id, university_id, code, name, name_ko").eq("id", id).maybeSingle();
  if (error) throw coursesError(error, "Couldn't load the course");
  return data ? toCourse(data) : null;
}

/** Add a course at a university. If it already exists (same code, or same name without a code), that one is returned. */
export async function addCourse(
  supabase: Client,
  universityId: string,
  course: { code?: string; name: string; nameKo?: string },
): Promise<CourseOption> {
  const code = course.code?.trim() || null;
  const { data, error } = await supabase
    .from("courses")
    .insert({ university_id: universityId, code, name: course.name.trim(), name_ko: course.nameKo?.trim() || null })
    .select("id, university_id, code, name, name_ko")
    .single();
  if (!error) return toCourse(data);
  if (error.code === "23505") {
    const wanted = code ?? course.name;
    const match = (await searchCourses(supabase, universityId, wanted, 5)).find((c) =>
      code ? c.code !== null && sameText(c.code, code) : c.code === null && (sameText(c.name, course.name) || (!!c.nameKo && sameText(c.nameKo, course.nameKo || course.name))),
    );
    if (match) return match;
  }
  throw coursesError(error, "Couldn't add the course");
}

/** Professor names already used on a course's materials, most used first. */
export async function courseProfessors(supabase: Client, courseId: string): Promise<string[]> {
  const { data, error } = await supabase.rpc("course_professors", { p_course: courseId });
  if (error) throw coursesError(error, "Couldn't load professors");
  return (data ?? []).map((p) => p.name);
}

export interface SavedCourse extends CourseOption {
  university: UniversityOption | null;
}

/** The signed-in user's "My courses", oldest first. */
export async function getMyCourses(supabase: Client): Promise<SavedCourse[]> {
  const { data, error } = await supabase
    .from("profile_courses")
    .select("created_at, course:courses(id, university_id, code, name, name_ko, university:universities(id, name, name_ko, verified))")
    .order("created_at");
  if (error) throw coursesError(error, "Couldn't load your courses");
  type Row = {
    course: { id: string; university_id: string; code: string | null; name: string; name_ko: string | null; university: { id: string; name: string; name_ko: string | null; verified: boolean } | null } | null;
  };
  return ((data ?? []) as unknown as Row[]).flatMap((r) =>
    r.course ? [{ ...toCourse(r.course), university: r.course.university ? toUniversity(r.course.university) : null }] : [],
  );
}

export async function saveMyCourse(supabase: Client, courseId: string) {
  const { error } = await supabase.from("profile_courses").insert({ course_id: courseId });
  if (error && error.code !== "23505") throw coursesError(error, "Couldn't save the course");
}

export async function removeMyCourse(supabase: Client, courseId: string) {
  const { error } = await supabase.from("profile_courses").delete().eq("course_id", courseId);
  if (error) throw coursesError(error, "Couldn't remove the course");
}
