"use client";

import { useId, useState } from "react";
import type { Concept } from "@/lib/types";

/**
 * The core concepts as self-test cards: only the term shows at first, so the
 * student can try to explain it before clicking to reveal the definition and
 * why it matters (active recall). Cards open in place, several can be open at
 * once, and "Show all" opens every card for plain reading.
 */
export default function ConceptsView({ concepts, onAskTutor }: { concepts: Concept[]; onAskTutor?: (text: string) => void }) {
  const id = useId();
  // Which cards are open; reset when a new set of concepts arrives (Regenerate).
  const [state, setState] = useState<{ for: Concept[]; open: Set<number> }>({ for: concepts, open: new Set() });
  const open = state.for === concepts ? state.open : new Set<number>();
  if (state.for !== concepts) setState({ for: concepts, open });

  const setOpen = (next: Set<number>) => setState({ for: concepts, open: next });
  const toggle = (i: number) => {
    const next = new Set(open);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setOpen(next);
  };
  const allOpen = open.size === concepts.length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="text-sm text-muted">
          Try to explain each term yourself, then tap it to check.{" "}
          <span aria-live="polite" className="whitespace-nowrap font-medium tabular-nums text-foreground">
            {open.size} of {concepts.length} revealed
          </span>
        </p>
        <button
          type="button"
          onClick={() => setOpen(allOpen ? new Set() : new Set(concepts.map((_, i) => i)))}
          className="btn-ghost -mr-2 shrink-0 text-sm"
        >
          {allOpen ? "Hide all" : "Show all"}
        </button>
      </div>

      {/* items-start: opening a card doesn't stretch the card next to it. */}
      <ul className="grid items-start gap-3 md:grid-cols-2">
        {concepts.map((c, i) => {
          const isOpen = open.has(i);
          const panelId = `${id}-concept-${i}`;
          return (
            <li
              key={i}
              className={`rounded-xl border border-l-4 bg-card transition-colors ${isOpen ? "border-border border-l-foreground" : "border-border border-l-border hover:border-l-muted"}`}
            >
              <h4>
                <button
                  type="button"
                  onClick={() => toggle(i)}
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  className="flex w-full items-center gap-3 rounded-xl p-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-foreground"
                >
                  <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-subtle text-xs font-semibold tabular-nums">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 font-bold leading-snug">{c.term}</span>
                  <span className="shrink-0 text-xs text-muted">{isOpen ? "Hide" : "Tap to reveal"}</span>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className={`h-4 w-4 shrink-0 text-muted transition-transform duration-200 motion-reduce:transition-none ${isOpen ? "rotate-180" : ""}`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
              </h4>
              {/* Opens smoothly (grid rows 0fr → 1fr); closed content can't be focused or read out. */}
              <div
                id={panelId}
                className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
              >
                <div className="overflow-hidden" inert={!isOpen}>
                  <dl className="space-y-2 px-4 pb-4 text-sm">
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Definition</dt>
                      <dd className="mt-0.5 leading-relaxed">{c.definition}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-wide text-foreground">Why it matters</dt>
                      <dd className="mt-0.5 leading-relaxed">{c.whyItMatters}</dd>
                    </div>
                    {onAskTutor && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => onAskTutor(`${c.term}: ${c.definition}`)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-semibold hover:bg-subtle"
                        >
                          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
                          </svg>
                          Ask the tutor about this
                        </button>
                      </div>
                    )}
                  </dl>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
