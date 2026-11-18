"use client";

import { MATERIAL_TYPES } from "@/lib/constants";
import { SECTORS, type MaterialFilters } from "@/lib/types";
import { useUniversities } from "@/lib/universities";
import { useAuth } from "./AuthProvider";

const labelClass = "mb-1 block text-xs font-semibold uppercase tracking-wide text-muted";

interface Props {
  filters: MaterialFilters;
  onChange: (filters: MaterialFilters) => void;
  showTypeFilter?: boolean;
  showRoleFilter?: boolean;
  /** All / Public / Private (My uploads only). */
  showVisibilityFilter?: boolean;
  /** Which materials the University list counts: public ones, or the user's own (My uploads). */
  universityScope?: "public" | "mine";
  label?: string;
}

/** Tailwind needs whole class names, so the column count is looked up rather than built. */
const XL_COLUMNS: Record<number, string> = { 4: "xl:grid-cols-4", 5: "xl:grid-cols-5", 6: "xl:grid-cols-6", 7: "xl:grid-cols-7" };

export default function FilterBar({
  filters,
  onChange,
  showTypeFilter = true,
  showRoleFilter = true,
  showVisibilityFilter = false,
  universityScope = "public",
  label = "Filter materials",
}: Props) {
  const set = <K extends keyof MaterialFilters>(key: K, value: MaterialFilters[K]) =>
    onChange({ ...filters, [key]: value });
  const { auth } = useAuth();
  // Universities that have materials here, A to Z (names differing only in case are merged).
  const universities = useUniversities(universityScope).filter((u) => u.materials > 0);
  const mine = auth.status === "signedIn" ? auth.profile?.university?.trim() || null : null;
  const myListed = mine ? universities.find((u) => u.name.toLowerCase() === mine.toLowerCase()) : undefined;
  // A chosen university stays selectable even if the list doesn't include it (yet).
  const chosenMissing =
    filters.university !== "all" && !universities.some((u) => u.name.toLowerCase() === filters.university.toLowerCase());
  const columns = 4 + (showTypeFilter ? 1 : 0) + (showRoleFilter ? 1 : 0) + (showVisibilityFilter ? 1 : 0);

  return (
    <div role="search" aria-label={label} className="panel p-5 sm:p-6">
      <label htmlFor="search" className={labelClass}>
        Search
      </label>
      <input
        id="search"
        type="search"
        placeholder="Search by title, course, description or sector…"
        value={filters.query}
        onChange={(e) => set("query", e.target.value)}
        className="field rounded-full px-5 py-3 text-base"
      />

      <div
        className={`mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 ${XL_COLUMNS[columns] ?? ""}`}
      >
        <div className="col-span-2 md:col-span-1">
          <label htmlFor="filter-sector" className={labelClass}>
            Sector
          </label>
          <select
            id="filter-sector"
            value={filters.sector}
            onChange={(e) => set("sector", e.target.value as MaterialFilters["sector"])}
            className="field rounded-full px-4"
          >
            <option value="all">All sectors</option>
            {SECTORS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        {showTypeFilter && (
          <div>
            <label htmlFor="filter-type" className={labelClass}>
              Material type
            </label>
            <select
              id="filter-type"
              value={filters.materialType}
              onChange={(e) => set("materialType", e.target.value as MaterialFilters["materialType"])}
              className="field rounded-full px-4"
            >
              <option value="all">All types</option>
              {MATERIAL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        )}
        {showRoleFilter && (
          <div>
            <label htmlFor="filter-role" className={labelClass}>
              Uploaded by
            </label>
            <select
              id="filter-role"
              value={filters.role}
              onChange={(e) => set("role", e.target.value as MaterialFilters["role"])}
              className="field rounded-full px-4"
            >
              <option value="all">Everyone</option>
              <option value="professor">Professor</option>
              <option value="student">Student</option>
            </select>
          </div>
        )}
        {showVisibilityFilter && (
          <div>
            <label htmlFor="filter-visibility" className={labelClass}>
              Visibility
            </label>
            <select
              id="filter-visibility"
              value={filters.visibility}
              onChange={(e) => set("visibility", e.target.value as MaterialFilters["visibility"])}
              className="field rounded-full px-4"
            >
              <option value="all">All</option>
              <option value="public">Public</option>
              <option value="private">Private</option>
            </select>
          </div>
        )}
        <div className="col-span-2 md:col-span-1">
          <label htmlFor="filter-university" className={labelClass}>
            University
          </label>
          <select
            id="filter-university"
            value={filters.university}
            onChange={(e) => set("university", e.target.value)}
            className="field rounded-full px-4"
          >
            <option value="all">All universities</option>
            {myListed && (
              <option value={myListed.name}>
                My university: {myListed.name} ({myListed.materials})
              </option>
            )}
            {chosenMissing && <option value={filters.university}>{filters.university}</option>}
            {/* My university is listed once, above. */}
            {universities
              .filter((u) => u !== myListed)
              .map((u) => (
                <option key={u.name} value={u.name}>
                  {u.name} ({u.materials})
                </option>
              ))}
          </select>
        </div>
        <div>
          <label htmlFor="filter-date" className={labelClass}>
            Upload date
          </label>
          <select
            id="filter-date"
            value={filters.date}
            onChange={(e) => set("date", e.target.value as MaterialFilters["date"])}
            className="field rounded-full px-4"
          >
            <option value="any">Any time</option>
            <option value="24h">Last 24 hours</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </select>
        </div>
        <div>
          <label htmlFor="filter-sort" className={labelClass}>
            Sort
          </label>
          <select
            id="filter-sort"
            value={filters.sort}
            onChange={(e) => set("sort", e.target.value as MaterialFilters["sort"])}
            className="field rounded-full px-4"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>
      </div>
    </div>
  );
}
