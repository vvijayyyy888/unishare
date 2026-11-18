"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getMyCourses, removeMyCourse, saveMyCourse, type SavedCourse } from "./courses";
import { createClient } from "./supabase/client";

// The signed-in user's "My courses", loaded once per page session and shared by
// the profile page and the course pickers (where they're offered first).

interface State {
  userId: string | null;
  /** Null while loading. */
  courses: SavedCourse[] | null;
  error: string | null;
}

const LOADING: State = { userId: null, courses: null, error: null };
const SIGNED_OUT: State = { userId: null, courses: [], error: null };
let state: State = LOADING;
let loadingFor: string | null = null;
const listeners = new Set<() => void>();

function publish(next: State) {
  state = next;
  listeners.forEach((l) => l());
}

async function load(userId: string) {
  loadingFor = userId;
  try {
    const courses = await getMyCourses(createClient());
    if (loadingFor === userId) publish({ userId, courses, error: null });
  } catch (err) {
    if (loadingFor === userId) publish({ userId, courses: [], error: err instanceof Error ? err.message : "Couldn't load your courses." });
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useMyCourses(userId: string | null): State {
  useEffect(() => {
    if (userId && state.userId !== userId && loadingFor !== userId) void load(userId);
  }, [userId]);
  const snapshot = useSyncExternalStore(subscribe, () => state, () => LOADING);
  if (!userId) return SIGNED_OUT;
  return snapshot.userId === userId ? snapshot : LOADING;
}

export const isMyCourse = (saved: State, courseId: string) => !!saved.courses?.some((c) => c.id === courseId);

/** Save a course to My courses. Returns an error message, or null. */
export async function addToMyCourses(userId: string, course: SavedCourse): Promise<string | null> {
  try {
    await saveMyCourse(createClient(), course.id);
  } catch (err) {
    return err instanceof Error ? err.message : "Couldn't save the course.";
  }
  if (state.userId === userId && state.courses && !state.courses.some((c) => c.id === course.id)) {
    publish({ ...state, courses: [...state.courses, course] });
  } else if (state.userId !== userId) {
    void load(userId);
  }
  return null;
}

/** Remove a course from My courses. Returns an error message, or null. */
export async function removeFromMyCourses(userId: string, courseId: string): Promise<string | null> {
  try {
    await removeMyCourse(createClient(), courseId);
  } catch (err) {
    return err instanceof Error ? err.message : "Couldn't remove the course.";
  }
  if (state.userId === userId && state.courses) publish({ ...state, courses: state.courses.filter((c) => c.id !== courseId) });
  return null;
}
