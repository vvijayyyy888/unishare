"use client";

import { useId, useState } from "react";
import { browseCourses, browseProfessors } from "@/lib/browse";
import { UPLOAD_WINDOW_LABEL, withoutFilter, type BrowseDefaults, type BrowseFilters, type UploadWindow } from "@/lib/browse-filters";
import { rememberCourse, rememberUniversity, useCourseInfo, useUniversityInfo } from "@/lib/browse-names";
import { MATERIAL_TYPES } from "@/lib/constants";
import { courseLabel, LANGUAGES, searchUniversities, TERMS, universityLabel, yearOptions } from "@/lib/courses";
import { createClient } from "@/lib/supabase/client";
import { SECTORS, type MaterialLanguage, type MaterialType, type Sector, type SortOrder, type Term, type UploaderRole } from "@/lib/types";
import { filterLabel } from "./ActiveFilters";
import FilterCombobox, { type FilterOption } from "./FilterCombobox";
import { SearchPill, SelectPill } from "./FilterPill";

const labelClass = "mb-1 block text-xs font-semibold uppercase tracking-wide text-muted";
const selectClass = "field rounded-full px-4";
const count = (n: number) => `${n} ${n === 1 ? "material" : "materials"}`;
/** The less-used filters: on wide screens they are behind "More filters". */
const MORE_KEYS = ["year", "term", "language", "sector", "role", "date"] as const;

/**
 * Browse's filters. On wide screens they are a row of pills that apply as they
 * change, with the less-used ones behind "More filters"; on phones they sit in a
 * sheet and apply with its Apply button (the parent decides).
 */
export default function FilterFields({
  filters,
  onChange,
  defaults,
  exceptMine,
  showRoleFilter,
  layout,
}: {
  filters: BrowseFilters;
  onChange: (next: BrowseFilters) => void;
  defaults: BrowseDefaults;
  exceptMine: boolean;
  showRoleFilter: boolean;
  /** "bar": pills on wide screens; "sheet": one column on phones. */
  layout: "bar" | "sheet";
}) {
  const id = useId();
  const set = (patch: Partial<BrowseFilters>) => onChange({ ...filters, ...patch });
  const university = useUniversityInfo(filters.universityId);
  const course = useCourseInfo(filters.courseId);
  // In the sheet, opens by itself when one of its filters is set.
  const [showMore, setShowMore] = useState(layout === "sheet" && !!(filters.sector || filters.role || filters.date));
  const field = (name: string) => `${id}-${name}`;

  const universityOptions = {
    allLabel: "All universities",
    loadKey: "universities",
    load: async (query: string): Promise<FilterOption[]> =>
      (await searchUniversities(createClient(), query, 8)).map((u) => ({
        key: u.id,
        label: universityLabel(u),
        detail: u.materials ? count(u.materials) : undefined,
        onSelect: () => {
          rememberUniversity(u);
          // A course belongs to one university; the professor may not teach there.
          set({ universityId: u.id, courseId: filters.universityId === u.id ? filters.courseId : null, professor: filters.universityId === u.id ? filters.professor : null });
        },
      })),
    onClear: () => set({ universityId: null, courseId: null }),
  };
  const courseOptions = {
    allLabel: "All courses",
    loadKey: `courses|${filters.universityId}`,
    load: async (query: string): Promise<FilterOption[]> =>
      (await browseCourses(createClient(), filters.universityId, query, exceptMine, 10)).map((c) => ({
        key: c.id,
        label: courseLabel(c),
        detail: [filters.universityId ? null : c.university, c.materials ? count(c.materials) : null].filter(Boolean).join(" · ") || undefined,
        onSelect: () => {
          rememberCourse({ ...c, university: { id: c.universityId, name: c.university, nameKo: null, verified: true } });
          set({ courseId: c.id, universityId: c.universityId, professor: null });
        },
      })),
    onClear: () => set({ courseId: null }),
  };
  const professorOptions = {
    allLabel: "All professors",
    loadKey: `professors|${filters.universityId}|${filters.courseId}`,
    load: async (query: string): Promise<FilterOption[]> =>
      (await browseProfessors(createClient(), { universityId: filters.universityId, courseId: filters.courseId }, query, exceptMine, 10)).map((p) => ({
        key: p.name,
        label: p.name,
        detail: count(p.materials),
        onSelect: () => set({ professor: p.name }),
      })),
    onClear: () => set({ professor: null }),
  };

  const typeOptions = (
    <>
      <option value="">All types</option>
      {MATERIAL_TYPES.map((t) => (
        <option key={t} value={t}>
          {t}
        </option>
      ))}
    </>
  );
  const setType = (value: string) => set({ materialType: (value || null) as MaterialType | null });

  /** A labelled dropdown (the sheet, and "More filters"). */
  const select = (name: string, label: string, value: string, onValue: (value: string) => void, options: React.ReactNode) => (
    <div>
      <label htmlFor={field(name)} className={labelClass}>
        {label}
      </label>
      <select id={field(name)} value={value} onChange={(e) => onValue(e.target.value)} className={selectClass}>
        {options}
      </select>
    </div>
  );

  const year = select(
    "year",
    "Year",
    String(filters.year ?? ""),
    (v) => set({ year: v ? Number(v) : null }),
    <>
      <option value="">All years</option>
      {yearOptions().map((y) => (
        <option key={y} value={y}>
          {y}
        </option>
      ))}
    </>,
  );
  const term = select(
    "term",
    "Term",
    filters.term ?? "",
    (v) => set({ term: (v || null) as Term | null }),
    <>
      <option value="">All terms</option>
      {TERMS.map((t) => (
        <option key={t.value} value={t.value}>
          {t.label} ({t.ko})
        </option>
      ))}
    </>,
  );
  const language = select(
    "language",
    "Language",
    filters.language ?? "",
    (v) => set({ language: (v || null) as MaterialLanguage | null }),
    <>
      <option value="">All languages</option>
      {LANGUAGES.map((l) => (
        <option key={l.value} value={l.value}>
          {l.label}
        </option>
      ))}
    </>,
  );
  const sector = select(
    "sector",
    "Sector",
    filters.sector ?? "",
    (v) => set({ sector: (v || null) as Sector | null }),
    <>
      <option value="">All sectors</option>
      {SECTORS.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </>,
  );
  const role =
    showRoleFilter &&
    select(
      "role",
      "Uploaded by",
      filters.role ?? "",
      (v) => set({ role: (v || null) as UploaderRole | null }),
      <>
        <option value="">Everyone</option>
        <option value="professor">Professors</option>
        <option value="student">Students</option>
      </>,
    );
  const date = select(
    "date",
    "Upload date",
    filters.date ?? "",
    (v) => set({ date: (v || null) as UploadWindow | null }),
    <>
      <option value="">Any time</option>
      {(Object.keys(UPLOAD_WINDOW_LABEL) as UploadWindow[]).map((w) => (
        <option key={w} value={w}>
          {UPLOAD_WINDOW_LABEL[w]}
        </option>
      ))}
    </>,
  );

  const chevron = (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`h-4 w-4 transition-transform ${showMore ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
  const toggleMore = (className: string, extra?: React.ReactNode) => (
    <button type="button" onClick={() => setShowMore(!showMore)} aria-expanded={showMore} aria-controls={showMore ? field("more") : undefined} className={className}>
      More filters
      {extra}
      {chevron}
    </button>
  );

  if (layout === "bar") {
    const universityName = university?.name ?? "…";
    const courseName = course ? courseLabel(course) : "…";
    const moreCount = MORE_KEYS.filter((k) => filters[k]).length;
    const remove = (key: "universityId" | "courseId" | "professor") => onChange(withoutFilter(filters, key));
    return (
      <>
        <SearchPill
          name="University"
          searchLabel="Search universities"
          value={filters.universityId ? universityName : null}
          removeLabel={filterLabel("universityId", filters, { university, course })}
          onRemove={() => remove("universityId")}
          {...universityOptions}
        />
        <SearchPill
          name="Course"
          searchLabel="Search courses"
          value={filters.courseId ? courseName : null}
          removeLabel={filterLabel("courseId", filters, { university, course })}
          onRemove={() => remove("courseId")}
          {...courseOptions}
        />
        <SearchPill
          name="Professor"
          searchLabel="Search professors"
          value={filters.professor}
          removeLabel={filterLabel("professor", filters, { university, course })}
          onRemove={() => remove("professor")}
          {...professorOptions}
        />
        {!defaults.lockedType && (
          <SelectPill name="Type" label="Material type" value={filters.materialType ?? ""} onChange={setType}>
            {typeOptions}
          </SelectPill>
        )}
        {toggleMore(
          "btn-ghost py-2 text-muted hover:text-foreground",
          moreCount > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-xs font-semibold text-on-primary">{moreCount}</span>,
        )}
        {showMore && (
          // On its own line, under the pills and the chips.
          <div id={field("more")} className="panel order-last grid basis-full grid-cols-3 gap-3 p-4">
            {year}
            {term}
            {language}
            {sector}
            {role}
            {date}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-4">
        <div>
          <label htmlFor={field("university")} className={labelClass}>
            University
          </label>
          <FilterCombobox id={field("university")} valueLabel={filters.universityId ? (university ? universityLabel(university) : "…") : null} {...universityOptions} />
        </div>
        <div>
          <label htmlFor={field("course")} className={labelClass}>
            Course
          </label>
          <FilterCombobox id={field("course")} valueLabel={filters.courseId ? (course ? courseLabel(course) : "…") : null} {...courseOptions} />
        </div>
        <div>
          <label htmlFor={field("professor")} className={labelClass}>
            Professor
          </label>
          <FilterCombobox id={field("professor")} valueLabel={filters.professor} {...professorOptions} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          {year}
          {term}
        </div>
        {!defaults.lockedType && select("type", "Material type", filters.materialType ?? "", setType, typeOptions)}
        {language}
        {select(
          "sort",
          "Sort",
          filters.sort,
          (v) => set({ sort: v as SortOrder }),
          <>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </>,
        )}
        <div className="flex items-end">{toggleMore("btn-ghost -ml-2 gap-1 text-muted hover:text-foreground")}</div>
      </div>

      {showMore && (
        <div id={field("more")} className="grid gap-4 border-t border-border pt-4">
          {sector}
          {role}
          {date}
        </div>
      )}
    </div>
  );
}
