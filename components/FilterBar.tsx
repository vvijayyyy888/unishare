"use client";

import { MATERIAL_TYPES } from "@/lib/constants";
import { SECTORS, type MaterialFilters } from "@/lib/types";

const labelClass = "mb-1 block text-xs font-semibold uppercase tracking-wide text-muted";

interface Props {
  filters: MaterialFilters;
  onChange: (filters: MaterialFilters) => void;
  showTypeFilter?: boolean;
  showRoleFilter?: boolean;
  /** All / Public / Private (My uploads only). */
  showVisibilityFilter?: boolean;
  label?: string;
}

export default function FilterBar({
  filters,
  onChange,
  showTypeFilter = true,
  showRoleFilter = true,
  showVisibilityFilter = false,
  label = "Filter materials",
}: Props) {
  const set = <K extends keyof MaterialFilters>(key: K, value: MaterialFilters[K]) =>
    onChange({ ...filters, [key]: value });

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
        className={`mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 ${
          showTypeFilter && showRoleFilter ? "xl:grid-cols-5" : showTypeFilter || showRoleFilter ? "xl:grid-cols-4" : ""
        }`}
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
