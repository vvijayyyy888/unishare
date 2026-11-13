"use client";

import { useEffect, useSyncExternalStore } from "react";
import { fetchAiUsage, type AiUsage } from "./ai";

// AI uses left today, shared by every tool tab. Read from /api/ai/usage (a
// count in the database; never an AI call) once per page session, and again
// after each generation, cancel or limit error.

let usage: AiUsage | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function refreshAiUsage(): Promise<void> {
  loading = fetchAiUsage().then((u) => {
    usage = u;
    listeners.forEach((l) => l());
  });
  return loading;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAiUsage(): AiUsage | null {
  useEffect(() => {
    if (!loading) void refreshAiUsage();
  }, []);
  return useSyncExternalStore(subscribe, () => usage, () => null);
}

/** "1:00 AM" in the viewer's own time zone (the uses reset at midnight UTC). */
export function resetTimeLabel(resetsAt: string | undefined): string {
  if (!resetsAt) return "midnight UTC";
  const at = new Date(resetsAt);
  const time = at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const tomorrow = at.toDateString() !== new Date().toDateString();
  return `${tomorrow ? "tomorrow at " : ""}${time} (midnight UTC)`;
}
