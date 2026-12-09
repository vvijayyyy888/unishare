"use client";

import { useRef } from "react";
import type { ViewMode } from "@/lib/viewer-mode";

// Each visible label is part of its full name, which screen readers and tooltips use.
const OPTIONS: { id: ViewMode; label: string; name: string; icon: React.ReactNode }[] = [
  { id: "vertical", label: "Vertical", name: "Vertical scroll", icon: <path d="M7 2.5h10M7 21.5h10M6 7h12v10H6z" /> },
  { id: "horizontal", label: "Horizontal", name: "Horizontal scroll", icon: <path d="M2.5 7v10M21.5 7v10M7 6h10v12H7z" /> },
  { id: "single", label: "Single", name: "Single page", icon: <path d="M6 3.5h12v17H6z" /> },
  { id: "spread", label: "Spread", name: "Two-page spread", icon: <path d="M3 5h18v14H3zM12 5v14" /> },
];

/**
 * The page-view modes as a small segmented control (a radio group: one tab stop, arrow keys
 * choose). Icons with short labels; icons alone when the toolbar is narrow.
 */
export default function ViewModeSwitch({
  mode,
  onChange,
  spreadAvailable,
}: {
  mode: ViewMode;
  onChange: (mode: ViewMode) => void;
  /** Narrow screens have no room for two pages side by side. */
  spreadAvailable: boolean;
}) {
  const group = useRef<HTMLDivElement>(null);
  const options = spreadAvailable ? OPTIONS : OPTIONS.filter((o) => o.id !== "spread");

  function onKeyDown(e: React.KeyboardEvent) {
    const at = options.findIndex((o) => o.id === mode);
    const to =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? (at + 1) % options.length
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? (at + options.length - 1) % options.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? options.length - 1
              : null;
    if (to === null) return;
    // These keys choose a mode here; they mustn't also turn the page.
    e.preventDefault();
    e.stopPropagation();
    onChange(options[to].id);
    group.current?.querySelectorAll<HTMLButtonElement>("[role=radio]")[to]?.focus();
  }

  return (
    <div ref={group} role="radiogroup" aria-label="Page view mode" onKeyDown={onKeyDown} className="ml-auto flex shrink-0 items-center rounded-lg bg-subtle p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === mode}
          aria-label={o.name}
          title={o.name}
          tabIndex={o.id === mode ? 0 : -1}
          onClick={() => onChange(o.id)}
          className={`flex h-7 min-w-7 items-center justify-center gap-0.5 rounded-md px-1 text-[0.7rem] font-semibold @max-[20rem]:min-w-6 ${
            o.id === mode ? "bg-card text-foreground shadow-sm" : "text-muted hover:text-foreground"
          }`}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {o.icon}
          </svg>
          <span className="hidden @min-[35.5rem]:inline">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
