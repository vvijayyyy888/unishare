"use client";

import { useEffect, useRef, useState } from "react";

export interface UploadToastState {
  id: string;
  message: string;
  materialIds: string[];
}

/** How long the toast stays (paused while hovered or focused). */
const VISIBLE_MS = 12_000;

/**
 * "Upload complete" for a student who left the Upload page: a small toast with
 * a View button (the material, or My uploads for several), instead of taking
 * them away from what they're doing. Top of the screen on phones (the upload panel is at the bottom),
 * bottom-left on larger screens.
 */
export default function UploadToast({ toast, onView, onClose }: { toast: UploadToastState; onView: () => void; onClose: () => void }) {
  const [paused, setPaused] = useState(false);
  // The latest onClose, so re-renders of the upload panel don't restart the timer.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => close.current(), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [paused]);

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="toast-in fixed inset-x-4 top-4 z-50 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-border bg-card px-4 py-3 text-sm shadow-2xl sm:inset-x-auto sm:bottom-4 sm:left-4 sm:top-auto sm:max-w-md md:left-[17rem]"
    >
      <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-on-primary">
        ✓
      </span>
      <p className="min-w-0 flex-1 font-medium">{toast.message}</p>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onView}
          aria-label={toast.materialIds.length === 1 ? "View the material" : "View in My uploads"}
          className="btn-primary px-3.5 py-1.5 text-xs"
        >
          View
        </button>
        <button type="button" onClick={onClose} aria-label="Dismiss" className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-subtle hover:text-foreground">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
    </div>
  );
}
