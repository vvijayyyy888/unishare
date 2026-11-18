"use client";

import type { BrowseFilters } from "@/lib/browse-filters";
import { rememberCourse } from "@/lib/browse-names";
import { courseLabel } from "@/lib/courses";
import { useMyCourses } from "@/lib/my-courses";

/** The user's saved courses as one-tap filters (tap again to clear). */
export default function MyCourseChips({
  userId,
  filters,
  onChange,
}: {
  userId: string;
  filters: BrowseFilters;
  onChange: (next: BrowseFilters) => void;
}) {
  const saved = useMyCourses(userId);
  const courses = saved.courses ?? [];
  if (!courses.length) return null;

  return (
    <div role="group" aria-label="My courses" className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
      <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-muted">My courses</span>
      {courses.map((c) => {
        const active = filters.courseId === c.id;
        const label = courseLabel(c);
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={active}
            title={label}
            onClick={() => {
              if (active) return onChange({ ...filters, courseId: null });
              rememberCourse(c);
              onChange({ ...filters, query: "", courseId: c.id, universityId: c.universityId, professor: null });
            }}
            className={`max-w-[16rem] shrink-0 truncate rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
              active ? "border-foreground bg-primary text-on-primary" : "border-border bg-card hover:bg-subtle"
            }`}
          >
            {c.code ?? c.name}
          </button>
        );
      })}
    </div>
  );
}
