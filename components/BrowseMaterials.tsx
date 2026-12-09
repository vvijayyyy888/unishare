"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMaterialsVersion } from "@/lib/material-events";
import { searchMaterials, type MaterialScope } from "@/lib/materials";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { Material, MaterialFilters, MaterialType } from "@/lib/types";
import { VIEW_LAYOUT, type ViewMode } from "@/lib/view-mode";
import { useAuth } from "./AuthProvider";
import type { CardMenuItem } from "./CardMenu";
import FilterBar from "./FilterBar";
import MaterialCard from "./MaterialCard";

const defaultFilters = (lockedType?: MaterialType): MaterialFilters => ({
  query: "",
  sector: "all",
  materialType: lockedType ?? "all",
  role: "all",
  date: "any",
  sort: "newest",
  visibility: "all",
  university: "all",
});

interface Props {
  /** Show only this material type (e.g. the Books page). Its filter is hidden. */
  lockedType?: MaterialType;
  /** Show the "Uploaded by" filter. */
  showRoleFilter?: boolean;
  heading?: string;
  headingId?: string;
  /** What to show when nothing has been uploaded yet (no filters active). */
  empty?: { title: string; text: string; actionHref: string; actionLabel: string };
  /**
   * Whose materials to list: everyone's (Books), everyone's except the signed-in
   * user's (Browse; everyone's when signed out), or only theirs (My uploads).
   */
  scope?: "everyone" | "exceptMine" | "mine";
  /** Extra buttons on each card, e.g. Delete on My uploads. */
  renderActions?: (material: Material) => ReactNode;
  /** Just-uploaded materials: marked "New", and the first is scrolled into view. */
  newIds?: string[];
  /** Card size: full cards (default), compact cards or a list. */
  view?: ViewMode;
  /** Selection mode: cards tick a checkbox instead of opening. */
  selection?: { selectedIds: ReadonlySet<string>; onToggle: (material: Material) => void };
  /** Told which materials are listed now (for "Select all"). */
  onResultsChange?: (materials: Material[]) => void;
  /** The bookmark (Save) on each card (default on). */
  showSave?: boolean;
  /** Options for each card's "⋯" menu. */
  menuItems?: (material: Material) => CardMenuItem[];
}

const DEFAULT_EMPTY = {
  title: "No materials yet",
  text: "Be the first to share something.",
  actionHref: "/upload",
  actionLabel: "Upload a material",
};

/** Wait this long after the last change before querying, so typing doesn't spam requests. */
const DEBOUNCE_MS = 250;

interface Results {
  /** The scope these were loaded for; results for another scope (e.g. before login) are never shown. */
  scopeKey: string;
  materials: Material[];
  total: number;
}

export default function BrowseMaterials({
  lockedType,
  showRoleFilter = true,
  heading = "Materials",
  headingId = "materials",
  empty = DEFAULT_EMPTY,
  scope = "everyone",
  renderActions,
  newIds = [],
  view = "grid",
  selection,
  onResultsChange,
  showSave = true,
  menuItems,
}: Props) {
  const [filters, setFilters] = useState(() => defaultFilters(lockedType));
  const [loaded, setResults] = useState<Results | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const { auth } = useAuth();
  const version = useMaterialsVersion();

  // Who is signed in decides what's listed, so wait for that before querying
  // (otherwise Browse would briefly show the user's own uploads).
  const userId = auth.status === "signedIn" ? auth.user.id : null;
  const dbScope: MaterialScope | null =
    scope === "everyone"
      ? { kind: "everyone" }
      : auth.status === "loading"
        ? null
        : scope === "exceptMine"
          ? userId
            ? { kind: "exceptUploader", uploaderId: userId }
            : { kind: "everyone" }
          : userId
            ? { kind: "uploader", uploaderId: userId }
            : null;
  const scopeKey = JSON.stringify(dbScope);
  const results = loaded?.scopeKey === scopeKey ? loaded : null;

  // Tell the page which materials are listed (for "Select all").
  const listed = results?.materials;
  useEffect(() => {
    onResultsChange?.(listed ?? []);
    // onResultsChange is a callback from the page; only a new list should trigger it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listed]);

  useEffect(() => {
    if (!isSupabaseConfigured || !dbScope) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const next = await searchMaterials(createClient(), filters, 0, dbScope);
        if (!cancelled) {
          setResults({ ...next, scopeKey });
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load materials.");
      }
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // dbScope is a new object each render; scopeKey is its stable identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, scopeKey, version]);

  async function loadMore() {
    if (!results || !dbScope) return;
    setLoadingMore(true);
    try {
      const more = await searchMaterials(createClient(), filters, results.materials.length, dbScope);
      setResults({ scopeKey, materials: [...results.materials, ...more.materials], total: more.total });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load more materials.");
    } finally {
      setLoadingMore(false);
    }
  }

  // Bring the first new material into view once it's listed (once per set of new materials).
  const scrolledFor = useRef<string | null>(null);
  const firstNew = newIds[0];
  const firstNewListed = !!firstNew && !!results?.materials.some((m) => m.id === firstNew);
  useEffect(() => {
    if (!firstNewListed || scrolledFor.current === firstNew) return;
    scrolledFor.current = firstNew;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(`material-${firstNew}`)?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
  }, [firstNewListed, firstNew]);

  const filtersActive = JSON.stringify(filters) !== JSON.stringify(defaultFilters(lockedType));
  const noun = lockedType === "Book" ? "books" : scope === "mine" ? "uploads" : "materials";

  return (
    <>
      <FilterBar
        filters={filters}
        onChange={setFilters}
        showTypeFilter={!lockedType}
        showRoleFilter={showRoleFilter}
        showVisibilityFilter={scope === "mine"}
        universityScope={scope === "mine" ? "mine" : "public"}
        label={`Filter ${noun}`}
      />

      <div className="mt-10 mb-5 flex items-baseline justify-between">
        <h2 id={headingId} className="scroll-mt-24 text-2xl font-semibold tracking-tight">
          {heading}
        </h2>
        {results && (
          <p className="text-sm text-muted" aria-live="polite">
            {results.total} {results.total === 1 ? "result" : "results"}
          </p>
        )}
      </div>

      {!isSupabaseConfigured ? (
        <Message title="Supabase isn't configured">
          Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local and restart the dev server.
        </Message>
      ) : error && !results ? (
        <Message title={`Couldn't load ${noun}`}>
          {error}
          <div className="mt-4">
            <button type="button" onClick={() => setFilters({ ...filters })} className="btn-primary">
              Try again
            </button>
          </div>
        </Message>
      ) : !results ? (
        <GridSkeleton />
      ) : results.materials.length === 0 ? (
        <Message title={filtersActive ? `No ${noun} match your search` : empty.title}>
          {filtersActive ? "Try different keywords or loosen the filters." : empty.text}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {filtersActive && (
              <button type="button" onClick={() => setFilters(defaultFilters(lockedType))} className="btn-primary">
                Clear filters
              </button>
            )}
            <Link href={empty.actionHref} className={filtersActive ? "btn-secondary" : "btn-primary"}>
              {empty.actionLabel}
            </Link>
          </div>
        </Message>
      ) : (
        <>
          <ul className={VIEW_LAYOUT[view]}>
            {results.materials.map((m) => (
              <li key={m.id} id={`material-${m.id}`} className="scroll-mt-24">
                <MaterialCard
                  material={m}
                  actions={renderActions?.(m)}
                  showVisibility={scope === "mine"}
                  isNew={newIds.includes(m.id)}
                  from={scope === "mine" ? "mine" : undefined}
                  view={view}
                  showSave={showSave}
                  menuItems={menuItems?.(m)}
                  selection={selection ? { selected: selection.selectedIds.has(m.id), onToggle: () => selection.onToggle(m) } : undefined}
                />
              </li>
            ))}
          </ul>
          {error && <p className="mt-4 text-sm text-danger" role="alert">{error}</p>}
          {results.materials.length < results.total && (
            <div className="mt-6 text-center">
              <button type="button" onClick={loadMore} disabled={loadingMore} className="btn-secondary">
                {loadingMore ? "Loading…" : `Load more (${results.total - results.materials.length} left)`}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

function Message({ icon, title, children }: { icon?: string; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-3xl border border-dashed border-field-border px-6 py-16 text-center">
      {icon && (
        <p className="text-3xl" aria-hidden="true">
          {icon}
        </p>
      )}
      <p className="text-lg font-semibold">{title}</p>
      <div className="mt-2 text-sm text-muted">{children}</div>
    </div>
  );
}

function GridSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="panel glass-card h-48 animate-pulse" />
      ))}
    </div>
  );
}
