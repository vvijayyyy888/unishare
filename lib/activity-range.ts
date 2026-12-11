"use client";

// How much the activity card shows (components/home/ActivityCard.tsx): half a year or a whole one,
// remembered on this device. localStorage may be blocked: the choice then lasts for this visit only.

import { useSyncExternalStore } from "react";
import { HALF_WEEKS, WEEKS } from "./activity";

export const ACTIVITY_RANGES = [
  { weeks: HALF_WEEKS, id: "6m", label: "6 months" },
  { weeks: WEEKS, id: "1y", label: "1 year" },
] as const;

type RangeId = (typeof ACTIVITY_RANGES)[number]["id"];

const KEY = "unishare:activity-range";
const listeners = new Set<() => void>();
let chosen: RangeId | null = null;

function read(): RangeId {
  if (chosen) return chosen;
  try {
    return localStorage.getItem(KEY) === "1y" ? "1y" : "6m";
  } catch {
    return "6m";
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function choose(id: RangeId) {
  chosen = id;
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // Storage blocked: remembered for this visit only.
  }
  listeners.forEach((listener) => listener());
}

/** The chosen range (half a year until chosen otherwise, which is also what the server draws). */
export function useActivityRange() {
  const id = useSyncExternalStore(subscribe, read, (): RangeId => "6m");
  return [ACTIVITY_RANGES.find((r) => r.id === id)!, choose] as const;
}
