"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { browseSuggestions, relatedCourses, type RelatedCourse, type Suggestion } from "@/lib/browse";
import { activeFilterKeys, noFilters, toMaterialFilters, withoutFilter, type BrowseDefaults, type BrowseFilters, type FilterKey } from "@/lib/browse-filters";
import { useCourseInfo, useUniversityInfo } from "@/lib/browse-names";
import { countMaterials, searchMaterials, type MaterialScope } from "@/lib/materials";
import { createClient } from "@/lib/supabase/client";
import type { Material } from "@/lib/types";
import MaterialCard from "../MaterialCard";
import { clearedFilters, filterLabel } from "./ActiveFilters";

const KIND_LABEL: Record<Suggestion["kind"], string> = { university: "University", course: "Course", professor: "Professor", material: "Material" };

/**
 * Nothing matched: what was searched, "Did you mean…?", the filter whose
 * removal finds the most (one click), the same course at other universities,
 * similar materials anywhere, and "Upload one". Never a blank page.
 */
export default function NoResults({
  filters,
  defaults,
  scope,
  exceptMine,
  noun,
  onApply,
  onPick,
}: {
  filters: BrowseFilters;
  defaults: BrowseDefaults;
  scope: MaterialScope;
  exceptMine: boolean;
  /** "materials" or "books". */
  noun: string;
  onApply: (next: BrowseFilters) => void;
  onPick: (suggestion: Suggestion) => void;
}) {
  const university = useUniversityInfo(filters.universityId);
  const course = useCourseInfo(filters.courseId);
  const keys = activeFilterKeys(filters, defaults);
  const query = filters.query.trim();
  const stateKey = JSON.stringify([filters, scope]);

  const [didYouMean, setDidYouMean] = useState<{ key: string; list: Suggestion[] } | null>(null);
  const [removals, setRemovals] = useState<{ key: string; list: { key: FilterKey; n: number }[] } | null>(null);
  const [related, setRelated] = useState<{ key: string; list: RelatedCourse[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();
    if (query) {
      // Close spellings anywhere (no other filters), e.g. "datastrctures" → Data Structures.
      browseSuggestions(supabase, query, { universityId: null, materialType: defaults.lockedType ?? null, exceptMine }, 3)
        .then((list) => !cancelled && setDidYouMean({ key: stateKey, list }))
        .catch(() => {});
    }
    // How many each filter hides: removing it finds this many.
    Promise.all(keys.map(async (key) => ({ key, n: await countMaterials(supabase, toMaterialFilters(withoutFilter(filters, key), defaults), scope) })))
      .then((list) => !cancelled && setRemovals({ key: stateKey, list }))
      .catch(() => {});
    if (filters.courseId) {
      relatedCourses(supabase, filters.courseId, exceptMine, 4)
        .then((list) => !cancelled && setRelated({ key: stateKey, list }))
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
    // stateKey covers the filters and the scope.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateKey]);

  // Similar materials anywhere: the search text, or the course's name, with no other filters.
  const topic = query || course?.name || "";
  const [similar, setSimilar] = useState<{ key: string; list: Material[] } | null>(null);
  const topicKey = topic ? JSON.stringify([topic, scope, defaults.lockedType]) : null;
  useEffect(() => {
    if (!topicKey) return;
    let cancelled = false;
    const anywhere = toMaterialFilters({ ...noFilters(), query: topic, materialType: defaults.lockedType ?? null }, defaults);
    searchMaterials(createClient(), anywhere, 0, scope)
      .then((r) => !cancelled && setSimilar({ key: topicKey, list: r.materials.slice(0, 3) }))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // topicKey covers the topic, scope and type.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicKey]);

  const names = { university, course };
  const suggestions = didYouMean?.key === stateKey ? didYouMean.list : [];
  const counts = (removals?.key === stateKey ? removals.list : []).filter((r) => r.n > 0).sort((a, b) => b.n - a.n);
  const best = counts[0];
  const others = counts.slice(1, 5);
  const sameCourse = related?.key === stateKey ? related.list : [];
  const similarList = similar?.key === topicKey ? similar.list : [];

  const searched = keys.filter((k) => k !== "query").map((k) => filterLabel(k, filters, names));
  const uploadParams = new URLSearchParams();
  if (defaults.lockedType) uploadParams.set("type", defaults.lockedType);
  if (filters.courseId) uploadParams.set("course", filters.courseId);
  const uploadQuery = uploadParams.toString();
  const uploadHref = `/upload${uploadQuery ? `?${uploadQuery}` : ""}`;

  return (
    <div className="rounded-3xl border border-dashed border-field-border px-5 py-8 sm:px-8 sm:py-10">
      <p className="text-lg font-semibold">No {noun} found</p>
      <p className="mt-1 text-sm text-muted">
        {query ? (
          <>
            You searched for <strong className="font-semibold text-foreground">“{query}”</strong>
          </>
        ) : (
          "You looked"
        )}
        {searched.length > 0 && (
          <>
            {" "}
            in <strong className="font-semibold text-foreground">{searched.join(" · ")}</strong>
          </>
        )}
        .
      </p>

      {suggestions.length > 0 && (
        <div className="mt-5">
          <p className="text-sm font-semibold">Did you mean…?</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <li key={`${s.kind}:${s.id}`}>
                <button type="button" onClick={() => onPick(s)} className="rounded-full border border-border px-3.5 py-1.5 text-left text-sm hover:bg-subtle">
                  <span className="text-muted">{KIND_LABEL[s.kind]}: </span>
                  <span className="font-medium">{s.label}</span>
                  {s.kind === "course" && s.detail && <span className="text-muted"> · {s.detail}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {best ? (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => onApply(withoutFilter(filters, best.key))} className="btn-primary">
            Remove “{filterLabel(best.key, filters, names)}” · {best.n} {best.n === 1 ? noun.replace(/s$/, "") : noun}
          </button>
          {others.map((r) => (
            <button key={r.key} type="button" onClick={() => onApply(withoutFilter(filters, r.key))} className="btn-secondary px-4 py-2">
              Remove “{filterLabel(r.key, filters, names)}” · {r.n}
            </button>
          ))}
        </div>
      ) : (
        keys.length > 1 && (
          <div className="mt-5">
            <button type="button" onClick={() => onApply(clearedFilters(filters, defaults))} className="btn-secondary">
              Clear all filters
            </button>
          </div>
        )
      )}

      {sameCourse.length > 0 && (
        <div className="mt-6">
          <p className="text-sm font-semibold">The same course at other universities</p>
          <ul className="mt-2 space-y-1.5">
            {sameCourse.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onApply({ ...filters, query: "", courseId: c.id, universityId: c.universityId, professor: null, year: null, term: null })}
                  className="link text-left text-sm"
                >
                  {c.label} · {c.university}
                </button>{" "}
                <span className="text-sm text-muted">
                  ({c.materials} {c.materials === 1 ? "material" : "materials"})
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {similarList.length > 0 && (
        <div className="mt-6">
          <p className="text-sm font-semibold">Similar {noun} anywhere</p>
          <ul className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {similarList.map((m) => (
              <li key={m.id}>
                <MaterialCard material={m} view="compact" />
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-border pt-5">
        <p className="text-sm text-muted">Have notes for this?</p>
        <Link href={uploadHref} className="btn-secondary">
          Upload one
        </Link>
      </div>
    </div>
  );
}
