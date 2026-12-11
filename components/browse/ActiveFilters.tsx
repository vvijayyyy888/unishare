"use client";

import {
  activeFilterKeys,
  noFilters,
  UPLOAD_WINDOW_LABEL,
  withoutFilter,
  type BrowseDefaults,
  type BrowseFilters,
  type FilterKey,
} from "@/lib/browse-filters";
import { useCourseInfo, useUniversityInfo, type CourseInfo } from "@/lib/browse-names";
import { courseLabel, languageLabel, termLabel, type UniversityOption } from "@/lib/courses";

/** How one filter reads ("Kyungsung University", "CS201 · Data Structures · …", "Fall"). */
export function filterLabel(
  key: FilterKey,
  f: BrowseFilters,
  names: { university: UniversityOption | null | undefined; course: CourseInfo | null | undefined },
): string {
  switch (key) {
    case "query":
      return `“${f.query.trim()}”`;
    case "universityId":
      return names.university?.name ?? "University";
    case "courseId":
      return names.course ? `${courseLabel(names.course)}${names.course.university ? ` · ${names.course.university.name}` : ""}` : "Course";
    case "professor":
      return `Prof. ${f.professor ?? ""}`;
    case "year":
      return String(f.year ?? "");
    case "term":
      return f.term ? termLabel(f.term) : "";
    case "materialType":
      return f.materialType ?? "";
    case "language":
      return f.language ? languageLabel(f.language) : "";
    case "sector":
      return f.sector ?? "";
    case "role":
      return f.role === "professor" ? "By professors" : "By students";
    case "date":
      return f.date ? UPLOAD_WINDOW_LABEL[f.date] : "";
  }
}

/** All filters cleared (sort and a locked type stay). */
export function clearedFilters(f: BrowseFilters, defaults: BrowseDefaults): BrowseFilters {
  return { ...noFilters(), sort: f.sort, materialType: defaults.lockedType ?? null };
}

/** Shown by the search box and the pills on wide screens, so they need no chip there. */
const SHOWN_IN_BAR: FilterKey[] = ["query", "universityId", "courseId", "professor", "materialType"];

/**
 * The filters in use, as chips: × removes one. "My university" brings the
 * user's university back after it was cleared; "Clear all" removes everything.
 */
export default function ActiveFilters({
  filters,
  defaults,
  onChange,
}: {
  filters: BrowseFilters;
  defaults: BrowseDefaults;
  onChange: (next: BrowseFilters) => void;
}) {
  const university = useUniversityInfo(filters.universityId);
  const course = useCourseInfo(filters.courseId);
  const keys = activeFilterKeys(filters, defaults);
  const offerMine = !!defaults.universityId && filters.universityId !== defaults.universityId && !filters.courseId;
  if (!keys.length && !offerMine) return null;

  return (
    // Phones: one row that scrolls sideways; wider screens: the chips join the row of pills.
    <div role="group" aria-label="Filters in use" className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:contents">
      {keys.map((key) => {
        const label = filterLabel(key, filters, { university, course });
        return (
          <button
            key={key}
            type="button"
            onClick={() => onChange(withoutFilter(filters, key))}
            aria-label={`Remove filter: ${label}`}
            title={label}
            className={`flex max-w-[18rem] shrink-0 items-center gap-1.5 rounded-full bg-primary py-1.5 pl-3.5 pr-2.5 text-sm font-medium text-on-primary hover:bg-primary-hover md:py-2 ${
              SHOWN_IN_BAR.includes(key) ? "md:hidden" : ""
            }`}
          >
            <span className="truncate">{label}</span>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        );
      })}
      {offerMine && (
        <button
          type="button"
          onClick={() => onChange({ ...filters, universityId: defaults.universityId, professor: null })}
          className="shrink-0 rounded-full border border-dashed border-field-border px-3.5 py-1.5 text-sm font-medium hover:bg-subtle"
        >
          + My university
        </button>
      )}
      {keys.length > 1 && (
        <button
          type="button"
          onClick={() => onChange(clearedFilters(filters, defaults))}
          className="shrink-0 px-2 py-1.5 text-sm font-medium text-muted underline-offset-2 hover:text-foreground hover:underline"
        >
          Clear all
        </button>
      )}
    </div>
  );
}
