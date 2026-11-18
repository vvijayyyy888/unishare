"use client";

import { useState } from "react";
import { courseLabel, type CourseChoice, type UniversityChoice } from "@/lib/courses";
import { addToMyCourses, removeFromMyCourses, useMyCourses } from "@/lib/my-courses";
import CoursePicker from "./CoursePicker";
import UniversityPicker from "./UniversityPicker";

/** The profile's "My courses": the courses someone takes or teaches, offered first when they upload. */
export default function MyCoursesPanel({ userId, university }: { userId: string; university: UniversityChoice | null }) {
  const saved = useMyCourses(userId);
  const [adding, setAdding] = useState<{ university: UniversityChoice | null; course: CourseChoice | null } | null>(null);
  const [status, setStatus] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  async function save(choice: CourseChoice | null) {
    if (!adding) return;
    if (choice?.kind !== "course") return setAdding({ ...adding, course: choice });
    const uni = adding.university;
    const error = await addToMyCourses(userId, {
      ...choice.course,
      university: uni?.id ? { id: uni.id, name: uni.name, nameKo: uni.nameKo ?? null, verified: true } : null,
    });
    setStatus(error ? { tone: "error", text: error } : { tone: "success", text: `Added ${courseLabel(choice.course)}.` });
    // Ready for the next one.
    setAdding({ ...adding, course: null });
  }

  async function remove(courseId: string, label: string) {
    setRemoving(courseId);
    const error = await removeFromMyCourses(userId, courseId);
    setStatus(error ? { tone: "error", text: error } : { tone: "success", text: `Removed ${label}.` });
    setRemoving(null);
  }

  const courses = saved.courses ?? [];
  return (
    <section aria-labelledby="my-courses-heading" className="panel p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="my-courses-heading" className="text-lg font-semibold">
            My courses
          </h2>
          <p className="mt-1 text-sm text-muted">The courses you take or teach. They&apos;re offered first when you upload.</p>
        </div>
        {!adding && !saved.error && (
          <button
            type="button"
            onClick={() => {
              setStatus(null);
              setAdding({ university, course: null });
            }}
            className="btn-secondary"
          >
            Add a course
          </button>
        )}
      </div>

      {saved.error ? (
        <p role="alert" className="mt-4 rounded-xl border-l-4 border-danger-border bg-danger-soft px-4 py-3 text-sm">
          {saved.error}
        </p>
      ) : saved.courses === null ? (
        <p className="mt-4 text-sm text-muted">Loading…</p>
      ) : courses.length === 0 ? (
        !adding && <p className="mt-4 text-sm text-muted">No courses yet.</p>
      ) : (
        <ul className="mt-4 flex flex-wrap gap-2" aria-label="My courses">
          {courses.map((c) => {
            const label = courseLabel(c);
            return (
              <li key={c.id} className="flex max-w-full items-center gap-1 rounded-full border border-border py-1 pl-3.5 pr-1 text-sm">
                <span className="min-w-0 truncate" title={label}>
                  {label}
                </span>
                {c.university && c.university.id !== university?.id && <span className="shrink-0 text-xs text-muted">· {c.university.name}</span>}
                <button
                  type="button"
                  onClick={() => void remove(c.id, label)}
                  disabled={removing === c.id}
                  aria-label={`Remove ${label} from My courses`}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted hover:bg-subtle hover:text-foreground disabled:opacity-50"
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                    <path d="M6 6l12 12M18 6 6 18" />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {adding && (
        <div className="mt-5 grid gap-4 rounded-2xl bg-subtle p-4 sm:grid-cols-2">
          <div>
            <label htmlFor="my-courses-university" className="mb-1.5 block text-sm font-semibold">
              University
            </label>
            <UniversityPicker
              id="my-courses-university"
              value={adding.university}
              onChange={(u) => setAdding({ university: u, course: null })}
            />
          </div>
          <div>
            <label htmlFor="my-courses-course" className="mb-1.5 block text-sm font-semibold">
              Course
            </label>
            <CoursePicker
              id="my-courses-course"
              universityId={adding.university?.id ?? null}
              userId={userId}
              value={adding.course}
              onChange={(c) => void save(c)}
              allowNone={false}
            />
          </div>
          <div className="sm:col-span-2">
            <button type="button" onClick={() => setAdding(null)} className="btn-secondary px-4 py-1.5">
              Done
            </button>
          </div>
        </div>
      )}

      {status && (
        <p role={status.tone === "error" ? "alert" : "status"} className={`mt-3 text-sm ${status.tone === "error" ? "text-danger" : "text-muted"}`}>
          {status.text}
        </p>
      )}
    </section>
  );
}
