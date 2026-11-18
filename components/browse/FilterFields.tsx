"use client";

import { useId, useState } from "react";
import { browseCourses, browseProfessors } from "@/lib/browse";
import { UPLOAD_WINDOW_LABEL, type BrowseDefaults, type BrowseFilters, type UploadWindow } from "@/lib/browse-filters";
import { rememberCourse, rememberUniversity, useCourseInfo, useUniversityInfo } from "@/lib/browse-names";
import { MATERIAL_TYPES } from "@/lib/constants";
import { courseLabel, LANGUAGES, searchUniversities, TERMS, universityLabel, yearOptions } from "@/lib/courses";
import { createClient } from "@/lib/supabase/client";
import { SECTORS, type MaterialLanguage, type MaterialType, type Sector, type SortOrder, type Term, type UploaderRole } from "@/lib/types";
import FilterCombobox from "./FilterCombobox";

const labelClass = "mb-1 block text-xs font-semibold uppercase tracking-wide text-muted";
const selectClass = "field rounded-full px-4";
const count = (n: number) => `${n} ${n === 1 ? "material" : "materials"}`;

/**
 * Browse's filters. On wide screens they apply as they change; on phones they
 * sit in a sheet and apply with its Apply button (the parent decides).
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
  /** "panel": a grid on wide screens; "sheet": one column on phones. */
  layout: "panel" | "sheet";
}) {
  const id = useId();
  const set = (patch: Partial<BrowseFilters>) => onChange({ ...filters, ...patch });
  const university = useUniversityInfo(filters.universityId);
  const course = useCourseInfo(filters.courseId);
  // Opens by itself when one of its filters is set; the chips show them when it's closed.
  const [showMore, setShowMore] = useState(!!(filters.sector || filters.role || filters.date));

  const universityText = filters.universityId ? (university ? universityLabel(university) : "…") : null;
  const courseText = filters.courseId ? (course ? courseLabel(course) : "…") : null;

  const grid = layout === "panel" ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-4" : "grid gap-4";
  const field = (name: string) => `${id}-${name}`;

  return (
    <div className="space-y-3">
      <div className={grid}>
        <div className={layout === "panel" ? "lg:col-span-2" : ""}>
          <label htmlFor={field("university")} className={labelClass}>
            University
          </label>
          <FilterCombobox
            id={field("university")}
            valueLabel={universityText}
            allLabel="All universities"
            loadKey="universities"
            load={async (query) =>
              (await searchUniversities(createClient(), query, 8)).map((u) => ({
                key: u.id,
                label: universityLabel(u),
                detail: u.materials ? count(u.materials) : undefined,
                onSelect: () => {
                  rememberUniversity(u);
                  // A course belongs to one university; the professor may not teach there.
                  set({ universityId: u.id, courseId: filters.universityId === u.id ? filters.courseId : null, professor: filters.universityId === u.id ? filters.professor : null });
                },
              }))
            }
            onClear={() => set({ universityId: null, courseId: null })}
          />
        </div>
        <div className={layout === "panel" ? "lg:col-span-2" : ""}>
          <label htmlFor={field("course")} className={labelClass}>
            Course
          </label>
          <FilterCombobox
            id={field("course")}
            valueLabel={courseText}
            allLabel="All courses"
            loadKey={`courses|${filters.universityId}`}
            load={async (query) =>
              (await browseCourses(createClient(), filters.universityId, query, exceptMine, 10)).map((c) => ({
                key: c.id,
                label: courseLabel(c),
                detail: [filters.universityId ? null : c.university, c.materials ? count(c.materials) : null].filter(Boolean).join(" · ") || undefined,
                onSelect: () => {
                  rememberCourse({ ...c, university: { id: c.universityId, name: c.university, nameKo: null, verified: true } });
                  set({ courseId: c.id, universityId: c.universityId, professor: null });
                },
              }))
            }
            onClear={() => set({ courseId: null })}
          />
        </div>
        <div className={layout === "panel" ? "lg:col-span-2" : ""}>
          <label htmlFor={field("professor")} className={labelClass}>
            Professor
          </label>
          <FilterCombobox
            id={field("professor")}
            valueLabel={filters.professor}
            allLabel="All professors"
            loadKey={`professors|${filters.universityId}|${filters.courseId}`}
            load={async (query) =>
              (await browseProfessors(createClient(), { universityId: filters.universityId, courseId: filters.courseId }, query, exceptMine, 10)).map((p) => ({
                key: p.name,
                label: p.name,
                detail: count(p.materials),
                onSelect: () => set({ professor: p.name }),
              }))
            }
            onClear={() => set({ professor: null })}
          />
        </div>
        <div className={layout === "panel" ? "grid grid-cols-2 gap-3 lg:col-span-2" : "grid grid-cols-2 gap-3"}>
          <div>
            <label htmlFor={field("year")} className={labelClass}>
              Year
            </label>
            <select
              id={field("year")}
              value={filters.year ?? ""}
              onChange={(e) => set({ year: e.target.value ? Number(e.target.value) : null })}
              className={selectClass}
            >
              <option value="">All years</option>
              {yearOptions().map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={field("term")} className={labelClass}>
              Term
            </label>
            <select id={field("term")} value={filters.term ?? ""} onChange={(e) => set({ term: (e.target.value || null) as Term | null })} className={selectClass}>
              <option value="">All terms</option>
              {TERMS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label} ({t.ko})
                </option>
              ))}
            </select>
          </div>
        </div>
        {!defaults.lockedType && (
          <div>
            <label htmlFor={field("type")} className={labelClass}>
              Material type
            </label>
            <select
              id={field("type")}
              value={filters.materialType ?? ""}
              onChange={(e) => set({ materialType: (e.target.value || null) as MaterialType | null })}
              className={selectClass}
            >
              <option value="">All types</option>
              {MATERIAL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label htmlFor={field("language")} className={labelClass}>
            Language
          </label>
          <select
            id={field("language")}
            value={filters.language ?? ""}
            onChange={(e) => set({ language: (e.target.value || null) as MaterialLanguage | null })}
            className={selectClass}
          >
            <option value="">All languages</option>
            {LANGUAGES.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={field("sort")} className={labelClass}>
            Sort
          </label>
          <select id={field("sort")} value={filters.sort} onChange={(e) => set({ sort: e.target.value as SortOrder })} className={selectClass}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>
        <div className={`flex items-end ${layout === "sheet" ? "" : "lg:justify-end"}`}>
          <button
            type="button"
            onClick={() => setShowMore(!showMore)}
            aria-expanded={showMore}
            aria-controls={showMore ? field("more") : undefined}
            className="btn-ghost -ml-2 gap-1 text-muted hover:text-foreground"
          >
            More filters
            <svg aria-hidden="true" viewBox="0 0 24 24" className={`h-4 w-4 transition-transform ${showMore ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </div>
      </div>

      {showMore && (
        <div id={field("more")} className={layout === "panel" ? "grid gap-3 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-4" : "grid gap-4 border-t border-border pt-4"}>
          <div>
            <label htmlFor={field("sector")} className={labelClass}>
              Sector
            </label>
            <select id={field("sector")} value={filters.sector ?? ""} onChange={(e) => set({ sector: (e.target.value || null) as Sector | null })} className={selectClass}>
              <option value="">All sectors</option>
              {SECTORS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          {showRoleFilter && (
            <div>
              <label htmlFor={field("role")} className={labelClass}>
                Uploaded by
              </label>
              <select id={field("role")} value={filters.role ?? ""} onChange={(e) => set({ role: (e.target.value || null) as UploaderRole | null })} className={selectClass}>
                <option value="">Everyone</option>
                <option value="professor">Professors</option>
                <option value="student">Students</option>
              </select>
            </div>
          )}
          <div>
            <label htmlFor={field("date")} className={labelClass}>
              Upload date
            </label>
            <select id={field("date")} value={filters.date ?? ""} onChange={(e) => set({ date: (e.target.value || null) as UploadWindow | null })} className={selectClass}>
              <option value="">Any time</option>
              {(Object.keys(UPLOAD_WINDOW_LABEL) as UploadWindow[]).map((w) => (
                <option key={w} value={w}>
                  {UPLOAD_WINDOW_LABEL[w]}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
    </div>
  );
}
