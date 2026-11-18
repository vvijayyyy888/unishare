"use client";

import { useEffect, useId, useRef, useState } from "react";
import { activeFilterKeys, type BrowseDefaults, type BrowseFilters } from "@/lib/browse-filters";
import { clearedFilters } from "./ActiveFilters";
import FilterFields from "./FilterFields";

/** How many filters are set (the search text and sort order aren't counted). */
export const filterCount = (f: BrowseFilters, defaults: BrowseDefaults) => activeFilterKeys(f, defaults).filter((k) => k !== "query").length;

/**
 * Phones: the filters in a sheet from the bottom. Changes are kept as a draft
 * and applied together with Apply; closing without applying keeps the old ones.
 */
export default function FilterSheet({
  filters,
  defaults,
  exceptMine,
  showRoleFilter,
  onApply,
  onClose,
}: {
  filters: BrowseFilters;
  defaults: BrowseDefaults;
  exceptMine: boolean;
  showRoleFilter: boolean;
  onApply: (next: BrowseFilters) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [draft, setDraft] = useState(filters);
  const n = filterCount(draft, defaults);

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="sheet fixed inset-x-0 bottom-0 top-auto m-0 max-h-[88dvh] w-full max-w-full rounded-t-3xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50"
    >
      <div className="flex max-h-[88dvh] flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 id={titleId} className="flex items-center gap-2 text-lg font-semibold">
            Filters
            {n > 0 && (
              <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-on-primary">
                {n} active
              </span>
            )}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close filters"
            className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-subtle hover:text-foreground"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <FilterFields filters={draft} onChange={setDraft} defaults={defaults} exceptMine={exceptMine} showRoleFilter={showRoleFilter} layout="sheet" />
        </div>
        <div className="flex gap-2 border-t border-border px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
          <button type="button" onClick={() => setDraft(clearedFilters(draft, defaults))} className="btn-secondary flex-1">
            Clear all
          </button>
          <button
            type="button"
            onClick={() => {
              onApply(draft);
              onClose();
            }}
            className="btn-primary flex-[2]"
          >
            Apply{n > 0 ? ` (${n})` : ""}
          </button>
        </div>
      </div>
    </dialog>
  );
}
