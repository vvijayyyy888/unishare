"use client";

import { useEffect, useState } from "react";
import { getCourse, getUniversity, type CourseOption, type UniversityOption } from "./courses";
import { createClient } from "./supabase/client";

// Names for the university and course ids in Browse's URL (chips, filter
// fields), loaded once per page session. Picking a suggestion stores the name
// it already has, so the chip shows it at once.

export interface CourseInfo extends CourseOption {
  university: UniversityOption | null;
}

const universities = new Map<string, UniversityOption | null>();
const courses = new Map<string, CourseInfo | null>();

export function rememberUniversity(u: UniversityOption) {
  universities.set(u.id, u);
}

export function rememberCourse(c: CourseInfo) {
  courses.set(c.id, c);
  if (c.university) universities.set(c.university.id, c.university);
}

async function loadCourse(id: string): Promise<CourseInfo | null> {
  const supabase = createClient();
  const course = await getCourse(supabase, id);
  if (!course) return null;
  const university = universities.get(course.universityId) ?? (await getUniversity(supabase, course.universityId));
  if (university) universities.set(university.id, university);
  return { ...course, university };
}

/** Undefined while loading; null when there's no id or it doesn't exist. */
function useCached<T>(map: Map<string, T | null>, id: string | null, load: (id: string) => Promise<T | null>): T | null | undefined {
  const [loaded, setLoaded] = useState<{ id: string; value: T | null } | null>(null);
  useEffect(() => {
    if (!id || map.has(id)) return;
    let cancelled = false;
    load(id)
      .then((value) => {
        map.set(id, value);
        if (!cancelled) setLoaded({ id, value });
      })
      .catch(() => !cancelled && setLoaded({ id, value: null }));
    return () => {
      cancelled = true;
    };
  }, [id, map, load]);
  if (!id) return null;
  if (map.has(id)) return map.get(id) as T | null;
  return loaded?.id === id ? loaded.value : undefined;
}

const loadUniversity = (id: string) => getUniversity(createClient(), id);

export const useUniversityInfo = (id: string | null) => useCached(universities, id, loadUniversity);
export const useCourseInfo = (id: string | null) => useCached(courses, id, loadCourse);
