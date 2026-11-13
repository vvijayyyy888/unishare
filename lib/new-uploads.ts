"use client";

// Hands the materials of a finished upload to My uploads, which highlights
// them and opens the quick-look preview. In memory only and taken once, so a
// reload or a later visit never opens the preview again.

let pending: string[] | null = null;
const listeners = new Set<(ids: string[]) => void>();

/** Show these new materials on My uploads (now, if it's open; otherwise when it next opens). */
export function showNewUploads(materialIds: string[]) {
  if (!materialIds.length) return;
  pending = materialIds;
  listeners.forEach((l) => l(materialIds));
}

/** The materials waiting to be shown, if any (doesn't clear them). */
export function peekNewUploads(): string[] | null {
  return pending;
}

/** Forget them once My uploads has picked them up. */
export function clearNewUploads() {
  pending = null;
}

/** Called when new materials are handed over while My uploads is already open. */
export function subscribeNewUploads(listener: (ids: string[]) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
