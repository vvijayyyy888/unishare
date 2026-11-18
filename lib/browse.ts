import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./supabase/database.types";

// Browse's search helpers (add_browse_search.sql): suggestions while typing,
// the Course and Professor filters, and the same course at other universities.
// They count only public, active materials; Browse leaves out the user's own.

type Client = SupabaseClient<Database>;

export const BROWSE_MIGRATION = "supabase/migrations/add_browse_search.sql";

function browseError(error: { code?: string; message: string }, context: string): Error {
  if (["PGRST202", "42883", "42P01"].includes(error.code ?? "") || /could not find the function/i.test(error.message)) {
    return new Error(`Search suggestions need a database update: run ${BROWSE_MIGRATION} in the Supabase SQL Editor.`);
  }
  return new Error(`${context}: ${error.message}`);
}

export type SuggestionKind = "university" | "course" | "professor" | "material";

export interface Suggestion {
  kind: SuggestionKind;
  /** University or course id, a professor's name key, or a material id. */
  id: string;
  label: string;
  /** University (courses), most common course (professors) or course (materials). */
  detail: string | null;
  universityId: string | null;
  /** Public materials (universities, courses, professors). */
  materials: number | null;
}

export interface SuggestionContext {
  universityId: string | null;
  materialType?: string | null;
  exceptMine: boolean;
}

/** What the search box suggests for a query, grouped: universities, courses, professors, materials. */
export async function browseSuggestions(supabase: Client, query: string, context: SuggestionContext, limit = 5): Promise<Suggestion[]> {
  const { data, error } = await supabase.rpc("browse_suggestions", {
    p_query: query,
    p_university: context.universityId,
    p_type: context.materialType ?? null,
    p_except_mine: context.exceptMine,
    p_limit: limit,
  });
  if (error) throw browseError(error, "Couldn't load suggestions");
  return (data ?? []).map((r) => ({
    kind: r.kind as SuggestionKind,
    id: r.id,
    label: r.label,
    detail: r.detail,
    universityId: r.university_id,
    materials: r.materials,
  }));
}

export interface CourseHit {
  id: string;
  universityId: string;
  university: string;
  code: string | null;
  name: string;
  nameKo: string | null;
  materials: number;
}

/** The Course filter: courses at a university (or any) matching a query; without one, those with materials. */
export async function browseCourses(supabase: Client, universityId: string | null, query: string, exceptMine: boolean, limit = 10): Promise<CourseHit[]> {
  const { data, error } = await supabase.rpc("browse_courses", {
    p_university: universityId,
    p_query: query,
    p_except_mine: exceptMine,
    p_limit: limit,
  });
  if (error) throw browseError(error, "Couldn't load courses");
  return (data ?? []).map((r) => ({
    id: r.id,
    universityId: r.university_id,
    university: r.university,
    code: r.code,
    name: r.name,
    nameKo: r.name_ko,
    materials: r.materials,
  }));
}

/** The Professor filter: professors named on public materials at a university or for a course. */
export async function browseProfessors(
  supabase: Client,
  scope: { universityId: string | null; courseId: string | null },
  query: string,
  exceptMine: boolean,
  limit = 10,
): Promise<{ name: string; materials: number }[]> {
  const { data, error } = await supabase.rpc("browse_professors", {
    p_university: scope.universityId,
    p_course: scope.courseId,
    p_query: query,
    p_except_mine: exceptMine,
    p_limit: limit,
  });
  if (error) throw browseError(error, "Couldn't load professors");
  return data ?? [];
}

export interface RelatedCourse {
  id: string;
  universityId: string;
  university: string;
  label: string;
  materials: number;
}

/** The same course at other universities (with public materials). */
export async function relatedCourses(supabase: Client, courseId: string, exceptMine: boolean, limit = 5): Promise<RelatedCourse[]> {
  const { data, error } = await supabase.rpc("related_courses", { p_course: courseId, p_except_mine: exceptMine, p_limit: limit });
  if (error) throw browseError(error, "Couldn't load related courses");
  return (data ?? []).map((r) => ({ id: r.id, universityId: r.university_id, university: r.university, label: r.label, materials: r.materials }));
}
