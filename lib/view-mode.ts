"use client";

import { useSyncExternalStore } from "react";

// How a list of materials is shown (Browse, Books, My uploads, Library), remembered per page
// and per device. localStorage may be blocked (private windows): the choice
// then lasts for this visit only.

export type ViewMode = "grid" | "compact" | "list";

export const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: "grid", label: "Grid" },
  { id: "compact", label: "Compact" },
  { id: "list", label: "List" },
];

/** The container for each view. */
export const VIEW_LAYOUT: Record<ViewMode, string> = {
  grid: "grid gap-4 sm:grid-cols-2 lg:grid-cols-3",
  compact: "grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4",
  list: "flex flex-col gap-2",
};

const memory = new Map<string, ViewMode>();
const listeners = new Set<() => void>();
const isMode = (v: unknown): v is ViewMode => v === "grid" || v === "compact" || v === "list";

function read(key: string): ViewMode {
  const remembered = memory.get(key);
  if (remembered) return remembered;
  try {
    const stored = localStorage.getItem(key);
    return isMode(stored) ? stored : "grid";
  } catch {
    return "grid";
  }
}

/** [view, setView] for a page, e.g. useViewMode("my-uploads"). */
export function useViewMode(page: string): [ViewMode, (mode: ViewMode) => void] {
  const key = `unishare:view:${page}`;
  const mode = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => read(key),
    (): ViewMode => "grid",
  );
  const set = (next: ViewMode) => {
    memory.set(key, next);
    try {
      localStorage.setItem(key, next);
    } catch {
      // Storage blocked: remembered for this visit only.
    }
    listeners.forEach((l) => l());
  };
  return [mode, set];
}
