"use client";

import { useSyncExternalStore } from "react";

// A tiny signal for "materials were added or removed", so lists (Browse,
// My uploads, Books) reload right after an upload or a delete, wherever the
// change happened.

let version = 0;
const listeners = new Set<() => void>();

export function notifyMaterialsChanged() {
  version++;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Changes whenever materials are added or removed; use it as an effect dependency to reload. */
export function useMaterialsVersion(): number {
  return useSyncExternalStore(subscribe, () => version, () => 0);
}
