"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Suggestion } from "@/lib/browse";
import { activeFilterKeys, browseQueryString, readBrowseFilters, toMaterialFilters, type BrowseDefaults, type BrowseFilters } from "@/lib/browse-filters";
import { addMeaningMatches, fetchMatches, meaningFilters, meaningSources, SEMANTIC_MIN_QUERY } from "@/lib/browse-semantic";
import { useMaterialsVersion } from "@/lib/material-events";
import { searchMaterials, type MaterialScope } from "@/lib/materials";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { Material, MaterialType, SortOrder } from "@/lib/types";
import { useViewMode, VIEW_LAYOUT } from "@/lib/view-mode";
import { useAuth } from "../AuthProvider";
import { ViewModeSwitch } from "../ListControls";
import MaterialCard from "../MaterialCard";
import ActiveFilters from "./ActiveFilters";
import CardSkeletons from "./CardSkeletons";
import FilterFields from "./FilterFields";
import FilterSheet, { filterCount } from "./FilterSheet";
import MyCourseChips from "./MyCourseChips";
import NoResults from "./NoResults";
import SearchBox from "./SearchBox";

interface Props {
  /** Only this material type (the Books page); its filter is hidden. */
  lockedType?: MaterialType;
  /** Leave out the signed-in user's own uploads (Browse) or not (Books). */
  scope?: "everyone" | "exceptMine";
  /** Start on the signed-in user's university. */
  startOnMyUniversity?: boolean;
  showRoleFilter?: boolean;
  heading?: string;
  headingId?: string;
  /** "materials" or "books". */
  noun?: string;
  /** Shown when nothing at all has been shared yet (no filters). */
  empty?: { title: string; text: string; actionHref: string; actionLabel: string };
}

const DEFAULT_EMPTY = { title: "No materials yet", text: "Be the first to share something.", actionHref: "/upload", actionLabel: "Upload a material" };

interface Loaded {
  key: string;
  /** Results are never shown for another account (e.g. before logging in). */
  scopeKey: string;
  materials: Material[];
  total: number;
  /** How far into the keyword results "Load more" has got. */
  keywordCount: number;
  /** Shown only because they are close in meaning: nothing has the typed words. */
  related: boolean;
  /** Matches by meaning are still on their way. */
  pending: boolean;
}

/**
 * Browse and Books: a search box with suggestions, filters (University, Course,
 * Professor and Type as pills, the rest behind "More filters"), "My courses"
 * chips, and the results. Everything chosen is in the URL, so a view can be shared and the
 * back button works; filtering, sorting and paging happen in the database.
 * For signed-in users a submitted search also looks by meaning (lib/browse-semantic.ts).
 */
export default function BrowseView({
  lockedType,
  scope = "exceptMine",
  startOnMyUniversity = true,
  showRoleFilter = true,
  heading = "Materials",
  headingId = "materials",
  noun = "materials",
  empty = DEFAULT_EMPTY,
}: Props) {
  const params = useSearchParams();
  const router = useRouter();
  const { auth } = useAuth();
  const version = useMaterialsVersion();
  const userId = auth.status === "signedIn" ? auth.user.id : null;
  const defaults: BrowseDefaults = {
    universityId: startOnMyUniversity && auth.status === "signedIn" ? (auth.profile?.universityId ?? null) : null,
    lockedType,
  };
  const filters = readBrowseFilters(params, defaults);
  // Grid, compact or list, as in the Library; remembered on this device, Books apart from Browse.
  const [view, setView] = useViewMode(lockedType ? "books" : "browse");
  const exceptMine = scope === "exceptMine" && !!userId;
  // Who is signed in decides the defaults and whose uploads are left out, so wait for it.
  const dbScope: MaterialScope | null =
    auth.status === "loading" ? null : exceptMine && userId ? { kind: "exceptUploader", uploaderId: userId } : { kind: "everyone" };
  const scopeKey = JSON.stringify(dbScope);
  // The search last submitted (Enter): it is also looked up by meaning while it's the one shown.
  const [submitted, setSubmitted] = useState<{ query: string; times: number } | null>(null);
  const byMeaning = !!userId && submitted?.query === filters.query.trim();
  const queryKey = JSON.stringify([filters, dbScope, byMeaning && submitted.times]);

  /** Show filters: a new history entry (push) or the same one (replace). */
  function apply(next: BrowseFilters, mode: "push" | "replace" = "push") {
    const url = `${window.location.pathname}${browseQueryString(next, defaults)}`;
    if (url === `${window.location.pathname}${window.location.search}`) return;
    if (mode === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }

  // The search box: what's typed reaches the URL after a short pause. The first
  // change of a search adds a history entry; the rest of the typing replaces it.
  const [text, setText] = useState(filters.query);
  const [urlQuery, setUrlQuery] = useState(filters.query);
  if (urlQuery !== filters.query) {
    // Back/forward, a picked suggestion or a cleared chip changed the search.
    setUrlQuery(filters.query);
    setText(filters.query);
  }
  useEffect(() => {
    if (text === filters.query) return;
    const timer = setTimeout(() => {
      // Read the URL now, so filters changed meanwhile aren't undone.
      const current = readBrowseFilters(new URLSearchParams(window.location.search), defaults);
      apply({ ...current, query: text }, current.query.trim() ? "replace" : "push");
    }, 350);
    return () => clearTimeout(timer);
    // Only typing starts the timer; it reads everything else when it fires.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  /** Enter, or "Search for …": show what's typed now, and look it up by meaning too. */
  function submit() {
    const query = text.trim().slice(0, 200);
    if (query.length < SEMANTIC_MIN_QUERY) return;
    const current = readBrowseFilters(new URLSearchParams(window.location.search), defaults);
    apply({ ...current, query: text }, current.query.trim() ? "replace" : "push");
    setSubmitted((last) => ({ query, times: (last?.times ?? 0) + 1 }));
  }

  // Filters chosen while typing keep what's typed.
  const applyFilters = (next: BrowseFilters) => apply({ ...next, query: text });

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  const [retries, setRetries] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured || !dbScope) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      const supabase = createClient();
      const wanted = toMaterialFilters(filters, defaults);
      // Asked alongside; the keyword results are shown as soon as they're in.
      const matches = byMeaning ? fetchMatches(wanted.query.trim(), meaningFilters(wanted, exceptMine)) : null;
      searchMaterials(supabase, wanted, 0, dbScope)
        .then(async (r) => {
          if (cancelled) return;
          const keyword = { key: queryKey, scopeKey, ...r, keywordCount: r.materials.length, related: false };
          setLoaded({ ...keyword, pending: !!matches });
          if (!matches) return;
          const merged = await addMeaningMatches(r, await matches, meaningSources(supabase, wanted, dbScope), wanted.sort).catch(() => null);
          if (!cancelled) setLoaded({ ...keyword, ...merged, pending: false });
        })
        .catch((err) => !cancelled && setFailed({ key: queryKey, message: err instanceof Error ? err.message : `Could not load ${noun}.` }));
    }, 80);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // queryKey covers the filters and the scope; version changes after uploads, edits and deletes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey, version, retries]);

  const results = loaded?.key === queryKey ? loaded : null;
  // While new results load, the previous ones stay (dimmed), but only for the same account.
  const shown = results ?? (loaded?.scopeKey === scopeKey ? loaded : null);
  const updating = !results && !!shown;
  const error = failed?.key === queryKey ? failed.message : null;

  async function loadMore() {
    if (!results || !dbScope) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const more = await searchMaterials(createClient(), toMaterialFilters(filters, defaults), results.keywordCount, dbScope);
      // Matches by meaning that have the words too are on the page already.
      const seen = new Set(results.materials.map((m) => m.id));
      setLoaded({
        ...results,
        materials: [...results.materials, ...more.materials.filter((m) => !seen.has(m.id))],
        keywordCount: results.keywordCount + more.materials.length,
        total: byMeaning ? results.total : more.total,
      });
    } catch (err) {
      setMoreError(err instanceof Error ? err.message : `Could not load more ${noun}.`);
    } finally {
      setLoadingMore(false);
    }
  }

  /** A picked suggestion becomes a filter (the text it came from is cleared), or opens the material. */
  function pick(s: Suggestion) {
    if (s.kind === "material") {
      router.push(`/materials/${s.id}`);
      return;
    }
    setText("");
    const base = { ...filters, query: "" };
    if (s.kind === "university") apply({ ...base, universityId: s.id, courseId: null, professor: null });
    else if (s.kind === "course") apply({ ...base, courseId: s.id, universityId: s.universityId, professor: null });
    else apply({ ...base, professor: s.label });
  }

  const [sheetOpen, setSheetOpen] = useState(false);
  const activeCount = filterCount(filters, defaults);
  const nothingChosen = activeFilterKeys(filters, defaults).length === 0;

  let content: React.ReactNode;
  if (!isSupabaseConfigured) {
    content = (
      <Message title="Supabase isn't configured">
        Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local and restart the dev server.
      </Message>
    );
  } else if (error && !shown) {
    content = (
      <Message title={`Couldn't load ${noun}`}>
        {error}
        <div className="mt-4">
          <button type="button" onClick={() => setRetries((n) => n + 1)} className="btn-primary">
            Try again
          </button>
        </div>
      </Message>
    );
  } else if (!shown || ((updating || shown.pending) && shown.materials.length === 0)) {
    content = <CardSkeletons label={`Loading ${noun}`} view={view} />;
  } else if (shown.materials.length === 0) {
    content = nothingChosen ? (
      <Message title={empty.title}>
        {empty.text}
        <div className="mt-4">
          <Link href={empty.actionHref} className="btn-primary">
            {empty.actionLabel}
          </Link>
        </div>
      </Message>
    ) : (
      <NoResults filters={filters} defaults={defaults} scope={dbScope ?? { kind: "everyone" }} exceptMine={exceptMine} noun={noun} onApply={apply} onPick={pick} />
    );
  } else {
    content = (
      <>
        {shown.related && <p className="mb-3 text-sm text-muted">Showing related results</p>}
        <ul aria-busy={updating} className={`${VIEW_LAYOUT[view]} transition-opacity ${updating ? "opacity-50" : ""}`}>
          {shown.materials.map((m) => (
            <li key={m.id}>
              <MaterialCard material={m} view={view} />
            </li>
          ))}
        </ul>
        {moreError && (
          <p className="mt-4 text-sm text-danger" role="alert">
            {moreError}
          </p>
        )}
        {results && !results.pending && results.materials.length < results.total && (
          <div className="mt-6 text-center">
            <button type="button" onClick={loadMore} disabled={loadingMore} className="btn-secondary">
              {loadingMore ? "Loading…" : `Load more (${results.total - results.materials.length} left)`}
            </button>
          </div>
        )}
      </>
    );
  }

  return (
    <section aria-labelledby={headingId}>
      {userId && (
        <div className="mb-3">
          <MyCourseChips userId={userId} filters={filters} onChange={applyFilters} />
        </div>
      )}
      {/* Phones: the search stays at the top while scrolling through the results (its parent is the
          whole section), with the filters in a sheet. Wider screens: the filter pills below it. */}
      <div
        role="search"
        aria-label={`Search ${noun}`}
        className="sticky top-14 z-10 -mx-4 bg-background/95 px-4 py-2 backdrop-blur sm:-mx-8 sm:px-8 md:static md:mx-0 md:bg-transparent md:p-0 md:backdrop-blur-none"
      >
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <SearchBox
              id={`${headingId}-search`}
              value={text}
              onChange={setText}
              onPick={pick}
              onSubmit={submit}
              context={{ universityId: filters.universityId, materialType: lockedType ?? filters.materialType, exceptMine }}
            />
          </div>
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-haspopup="dialog"
            aria-label={activeCount ? `Filters, ${activeCount} active` : "Filters"}
            className="btn-secondary shrink-0 gap-1.5 px-3.5 py-3 md:hidden"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 6h16M7 12h10M10 18h4" />
            </svg>
            <span className="max-[420px]:hidden">Filters</span>
            {activeCount > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-xs font-semibold text-on-primary">{activeCount}</span>}
          </button>
        </div>
      </div>
      {/* Wide screens: one row of pills, then chips for whatever else is set. Phones: the chips only. */}
      <div role="group" aria-label={`Filter ${noun}`} className="mt-3 empty:hidden md:flex md:flex-wrap md:items-center md:gap-2">
        <div className="hidden md:contents">
          <FilterFields filters={filters} onChange={applyFilters} defaults={defaults} exceptMine={exceptMine} showRoleFilter={showRoleFilter} layout="bar" />
        </div>
        <ActiveFilters filters={filters} defaults={defaults} onChange={apply} />
      </div>

      <div className="mb-4 mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 id={headingId} className="scroll-mt-32 text-2xl font-semibold tracking-tight">
          {heading}
        </h2>
        <div className="flex items-center gap-3">
          {shown && (
            <p className="text-sm text-muted" aria-live="polite">
              {updating ? "Updating…" : `${shown.total} ${shown.total === 1 ? "result" : "results"}`}
            </p>
          )}
          {/* Phones sort in the filter sheet. */}
          <select
            aria-label="Sort"
            value={filters.sort}
            onChange={(e) => applyFilters({ ...filters, sort: e.target.value as SortOrder })}
            className="hidden cursor-pointer rounded-full bg-transparent py-1.5 pl-2 pr-1 text-sm font-medium hover:bg-subtle md:block"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
          <ViewModeSwitch value={view} onChange={setView} />
        </div>
      </div>
      {content}

      {sheetOpen && (
        <FilterSheet
          filters={filters}
          defaults={defaults}
          exceptMine={exceptMine}
          showRoleFilter={showRoleFilter}
          onApply={applyFilters}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </section>
  );
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-3xl border border-dashed border-field-border px-6 py-16 text-center">
      <p className="text-lg font-semibold">{title}</p>
      <div className="mt-2 text-sm text-muted">{children}</div>
    </div>
  );
}
