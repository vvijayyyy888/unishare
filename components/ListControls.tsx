"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { VIEW_MODES, type ViewMode } from "@/lib/view-mode";

/** Grid / Compact / List, as a small segmented control (radio buttons). */
export function ViewModeSwitch({ value, onChange }: { value: ViewMode; onChange: (mode: ViewMode) => void }) {
  const name = useId();
  return (
    <fieldset className="inline-flex shrink-0 rounded-full border border-border bg-card p-1">
      <legend className="sr-only">View</legend>
      {VIEW_MODES.map((m) => (
        <label
          key={m.id}
          title={m.label}
          className={`grid h-8 w-9 cursor-pointer place-items-center rounded-full transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-foreground ${
            value === m.id ? "bg-primary text-on-primary" : "text-muted hover:text-foreground"
          }`}
        >
          <input type="radio" name={name} value={m.id} checked={value === m.id} onChange={() => onChange(m.id)} className="sr-only" />
          <span className="sr-only">{m.label}</span>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {m.id === "grid" ? (
              <>
                <rect x="4" y="4" width="7" height="7" rx="1.5" />
                <rect x="13" y="4" width="7" height="7" rx="1.5" />
                <rect x="4" y="13" width="7" height="7" rx="1.5" />
                <rect x="13" y="13" width="7" height="7" rx="1.5" />
              </>
            ) : m.id === "compact" ? (
              <>
                <rect x="3.5" y="4" width="4.5" height="4.5" rx="1" />
                <rect x="9.75" y="4" width="4.5" height="4.5" rx="1" />
                <rect x="16" y="4" width="4.5" height="4.5" rx="1" />
                <rect x="3.5" y="10" width="4.5" height="4.5" rx="1" />
                <rect x="9.75" y="10" width="4.5" height="4.5" rx="1" />
                <rect x="16" y="10" width="4.5" height="4.5" rx="1" />
                <rect x="3.5" y="16" width="4.5" height="4.5" rx="1" />
                <rect x="9.75" y="16" width="4.5" height="4.5" rx="1" />
              </>
            ) : (
              <path d="M8.5 6.5h12M8.5 12h12M8.5 17.5h12M4 6.5h.01M4 12h.01M4 17.5h.01" />
            )}
          </svg>
        </label>
      ))}
    </fieldset>
  );
}

/**
 * The bar shown while selecting materials: how many are selected, Select all,
 * Clear, the page's actions, and Done. Stays at the bottom of the screen while
 * the list scrolls. Escape leaves selection mode (unless a dialog is open).
 */
export function SelectionBar({
  count,
  total,
  onSelectAll,
  onClear,
  onDone,
  children,
}: {
  count: number;
  /** How many can be selected in the current list. */
  total: number;
  onSelectAll: () => void;
  onClear: () => void;
  onDone: () => void;
  /** The actions (disabled by the page while nothing is selected). */
  children: ReactNode;
}) {
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("dialog[open]")) done.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div
      role="region"
      aria-label="Selection"
      className="sticky bottom-3 z-30 mt-6 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card px-3 py-2.5 shadow-2xl sm:bottom-4 sm:px-4"
    >
      <p aria-live="polite" className="mr-auto text-sm font-semibold tabular-nums">
        {count} selected
      </p>
      <button type="button" onClick={onSelectAll} disabled={total === 0 || count === total} className="btn-ghost px-3 py-1.5 text-sm disabled:opacity-40">
        Select all ({total})
      </button>
      {count > 0 && (
        <button type="button" onClick={onClear} className="btn-ghost px-3 py-1.5 text-sm">
          Clear
        </button>
      )}
      <span aria-hidden="true" className="mx-1 hidden h-6 w-px bg-border sm:block" />
      {children}
      <button type="button" onClick={onDone} className="btn-primary px-4 py-1.5 text-sm">
        Done
      </button>
    </div>
  );
}
