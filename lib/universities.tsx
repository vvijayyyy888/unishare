"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "./supabase/client";

// University names for the University filter (Browse, Books, My uploads). Read
// once per page session from known_universities() (add_material_university.sql),
// which merges names that differ only in case and counts materials with the
// caller's rights. Choosing a university (sign-up, profile, upload) searches the
// university list instead: see UniversityPicker and lib/courses.ts.

export interface KnownUniversity {
  name: string;
  /** Materials from this university (public ones, or the caller's own for scope "mine"). */
  materials: number;
}

type Scope = "public" | "mine";
const lists: Record<Scope, KnownUniversity[] | null> = { public: null, mine: null };
const loading: Record<Scope, boolean> = { public: false, mine: false };
const listeners = new Set<() => void>();

async function load(scope: Scope) {
  const { data, error } = await createClient().rpc("known_universities", { scope });
  // Before the migration the function doesn't exist: no suggestions, no filter options.
  lists[scope] = error ? [] : (data ?? []);
  listeners.forEach((l) => l());
}

/** Reload after an upload or an edit, so new names appear. */
export function refreshUniversities() {
  for (const scope of ["public", "mine"] as const) if (lists[scope] !== null) void load(scope);
}

export function useUniversities(scope: Scope = "public"): KnownUniversity[] {
  useEffect(() => {
    if (!loading[scope]) {
      loading[scope] = true;
      void load(scope);
    }
  }, [scope]);
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => lists[scope] ?? EMPTY,
    () => EMPTY,
  );
}
const EMPTY: KnownUniversity[] = [];
