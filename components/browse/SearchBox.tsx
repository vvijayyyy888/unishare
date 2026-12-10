"use client";

import { useEffect, useState } from "react";
import { browseSuggestions, type Suggestion, type SuggestionContext, type SuggestionKind } from "@/lib/browse";
import { createClient } from "@/lib/supabase/client";
import Combobox, { type ComboOption } from "../Combobox";

const GROUP: Record<SuggestionKind, string> = {
  university: "Universities",
  course: "Courses",
  professor: "Professors",
  material: "Materials",
};

const count = (n: number | null) => (n === null ? null : `${n} ${n === 1 ? "material" : "materials"}`);

function detailOf(s: Suggestion): string | undefined {
  const parts = s.kind === "material" ? [s.detail] : s.kind === "university" ? [count(s.materials)] : [s.detail, count(s.materials)];
  return parts.filter(Boolean).join(" · ") || undefined;
}

/**
 * Browse's search box. What's typed filters the list as you type (titles,
 * courses, professors, descriptions); suggestions below are grouped as
 * universities, courses, professors and materials, and picking one applies it
 * as a filter (or opens the material).
 */
export default function SearchBox({
  id,
  value,
  onChange,
  onPick,
  onSubmit,
  context,
}: {
  id: string;
  value: string;
  onChange: (text: string) => void;
  onPick: (suggestion: Suggestion) => void;
  /** The search was submitted: Enter, or "Search for …". */
  onSubmit: () => void;
  context: SuggestionContext;
}) {
  const query = value.trim();
  const requestKey = query ? `${context.universityId}|${context.materialType}|${context.exceptMine}|${query}` : null;
  const [results, setResults] = useState<{ key: string; list: Suggestion[]; error?: string } | null>(null);

  useEffect(() => {
    if (!requestKey) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      browseSuggestions(createClient(), query, context, 4)
        .then((list) => !cancelled && setResults({ key: requestKey, list }))
        .catch((err) => !cancelled && setResults({ key: requestKey, list: [], error: err instanceof Error ? err.message : "Couldn't load suggestions." }));
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // requestKey covers the query and the context.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  const current = results?.key === requestKey ? results : null;
  const options: ComboOption[] = [];
  if (query) {
    // The text itself already filters the list; this closes the suggestions and submits the search.
    options.push({ key: "__search", action: true, label: <>Search for “{query}”</>, onSelect: onSubmit });
  }
  for (const s of current?.list ?? []) {
    options.push({ key: `${s.kind}:${s.id}`, group: GROUP[s.kind], label: s.label, detail: detailOf(s), onSelect: () => onPick(s) });
  }

  return (
    <div className="relative">
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="pointer-events-none absolute left-4 top-1/2 z-[1] h-5 w-5 -translate-y-1/2 text-muted"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <Combobox
        id={id}
        value={value}
        onValueChange={onChange}
        onSubmit={onSubmit}
        options={options}
        loading={!!requestKey && !current}
        emptyText={current?.error}
        placeholder="Courses, professors, titles…"
        ariaLabel="Search courses, professors and titles, in Korean or English"
        className={`rounded-full py-3 pl-11 text-base ${value ? "pr-11" : "pr-4"}`}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 z-[1] grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-subtle hover:text-foreground"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      )}
    </div>
  );
}
