"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "./supabase/client";

// University names for the University filter and for the suggestions shown
// while typing a university (sign-up, profile, upload). Read once per page
// session from known_universities() (add_material_university.sql), which merges
// names that differ only in case and counts materials with the caller's rights.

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

/** Collapse spaces and trim, as the database does on save. */
export const normaliseUniversity = (name: string) => name.replace(/\s+/g, " ").trim();

/**
 * A <datalist> of known university names for an input (`list={id}`), so people
 * pick an existing spelling instead of inventing a new one.
 */
export function UniversityOptions({ id }: { id: string }) {
  const names = useUniversities("public");
  return (
    <datalist id={id}>
      {names.map((u) => (
        <option key={u.name} value={u.name} />
      ))}
    </datalist>
  );
}
