"use client";

import { useEffect, useState } from "react";
import {
  courseProfessors,
  LANGUAGES,
  termOf,
  TERMS,
  yearOptions,
  type CourseChoice,
  type UniversityChoice,
} from "@/lib/courses";
import { addToMyCourses, isMyCourse, removeFromMyCourses, useMyCourses } from "@/lib/my-courses";
import { createClient } from "@/lib/supabase/client";
import type { MaterialLanguage, Profile, Term } from "@/lib/types";
import { useAuth } from "./AuthProvider";
import CoursePicker from "./CoursePicker";
import UniversityPicker from "./UniversityPicker";

/** Where a material is from and when: shared by the upload form and Edit details. */
export interface CourseFieldsValue {
  university: UniversityChoice | null;
  /** Null until the uploader chooses (a course, or "Not for a specific course"). */
  course: CourseChoice | null;
  professor: string;
  year: number | null;
  term: Term | null;
  /** Null: detect from the text. */
  language: MaterialLanguage | null;
}

export type CourseFieldsErrors = Partial<Record<"university" | "course" | "professor", string>>;

/** New uploads: the uploader's university, the current year and term, no course yet. */
export function courseFieldsDefaults(profile: Profile | null, now = new Date()): CourseFieldsValue {
  return {
    university: profileUniversity(profile),
    course: null,
    professor: "",
    year: now.getFullYear(),
    term: termOf(now),
    language: null,
  };
}

export function profileUniversity(profile: Profile | null): UniversityChoice | null {
  if (!profile?.university && !profile?.universityId) return null;
  return { id: profile.universityId, name: profile.university, nameKo: profile.universityNameKo };
}

/** Problems that stop saving. */
export function courseFieldsErrors(value: CourseFieldsValue): CourseFieldsErrors {
  const errors: CourseFieldsErrors = {};
  if (!value.course) errors.course = "Choose a course, or “Not for a specific course”.";
  if (value.professor.trim().length > 80) errors.professor = "Keep the professor's name under 80 characters.";
  return errors;
}

/**
 * University, course, professor, year, term and language, laid out for a
 * two-column grid. Changing the university drops a course from another one;
 * professors already used for the chosen course are suggested.
 */
export default function CourseFields({
  idPrefix,
  value,
  onChange,
  errors = {},
  labelClass,
}: {
  idPrefix: string;
  value: CourseFieldsValue;
  onChange: (value: CourseFieldsValue) => void;
  errors?: CourseFieldsErrors;
  labelClass: string;
}) {
  const { auth } = useAuth();
  const userId = auth.status === "signedIn" ? auth.user.id : null;
  const set = (patch: Partial<CourseFieldsValue>) => onChange({ ...value, ...patch });
  const courseId = value.course?.kind === "course" ? value.course.course.id : null;
  const universityId = value.university?.id ?? null;

  // Professors already named on this course's materials.
  const [professors, setProfessors] = useState<{ courseId: string; names: string[] } | null>(null);
  useEffect(() => {
    if (!courseId) return;
    let cancelled = false;
    courseProfessors(createClient(), courseId)
      .then((names) => !cancelled && setProfessors({ courseId, names }))
      .catch(() => !cancelled && setProfessors({ courseId, names: [] }));
    return () => {
      cancelled = true;
    };
  }, [courseId]);
  const suggestions = courseId && professors?.courseId === courseId ? professors.names : [];

  const fieldId = (name: string) => `${idPrefix}-${name}`;
  const describedBy = (name: keyof CourseFieldsErrors, hint = false) =>
    errors[name] ? `${fieldId(name)}-error` : hint ? `${fieldId(name)}-hint` : undefined;

  return (
    <>
      <div>
        <label htmlFor={fieldId("university")} className={labelClass}>
          University
        </label>
        <UniversityPicker
          id={fieldId("university")}
          value={value.university}
          onChange={(university) => {
            // A course belongs to one university: choosing another means choosing the course again.
            const keepCourse = value.course?.kind !== "course" || value.course.course.universityId === university?.id;
            set({ university, ...(keepCourse ? {} : { course: null }) });
          }}
          invalid={!!errors.university}
          describedBy={describedBy("university")}
        />
        <FieldError id={`${fieldId("university")}-error`} message={errors.university} />
      </div>

      <div>
        <label htmlFor={fieldId("course")} className={labelClass}>
          Course <span className="text-danger" aria-hidden="true">*</span>
        </label>
        <CoursePicker
          id={fieldId("course")}
          universityId={universityId}
          userId={userId}
          value={value.course}
          onChange={(course) => set({ course })}
          invalid={!!errors.course}
          describedBy={describedBy("course")}
        />
        <FieldError id={`${fieldId("course")}-error`} message={errors.course} />
        {userId && value.course?.kind === "course" && value.university && <MyCourseToggle userId={userId} choice={value.course} university={value.university} />}
      </div>

      <div>
        <label htmlFor={fieldId("professor")} className={labelClass}>
          Professor <span className="font-normal text-muted">(optional)</span>
        </label>
        <input
          id={fieldId("professor")}
          value={value.professor}
          onChange={(e) => set({ professor: e.target.value })}
          list={suggestions.length ? fieldId("professors") : undefined}
          maxLength={80}
          autoComplete="off"
          placeholder={suggestions[0] ? `e.g. ${suggestions[0]}` : "e.g. Kim Minsu or 김민수"}
          aria-invalid={!!errors.professor || undefined}
          aria-describedby={describedBy("professor")}
          className={`field ${errors.professor ? "border-danger-border" : ""}`}
        />
        {suggestions.length > 0 && (
          <datalist id={fieldId("professors")}>
            {suggestions.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        )}
        <FieldError id={`${fieldId("professor")}-error`} message={errors.professor} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={fieldId("year")} className={labelClass}>
            Year
          </label>
          <select
            id={fieldId("year")}
            value={value.year ?? ""}
            onChange={(e) => set({ year: e.target.value ? Number(e.target.value) : null })}
            className="field"
          >
            <option value="">Not set</option>
            {yearOptions().map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={fieldId("term")} className={labelClass}>
            Term
          </label>
          <select id={fieldId("term")} value={value.term ?? ""} onChange={(e) => set({ term: (e.target.value || null) as Term | null })} className="field">
            <option value="">Not set</option>
            {TERMS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label} ({t.ko})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor={fieldId("language")} className={labelClass}>
          Language
        </label>
        <select
          id={fieldId("language")}
          value={value.language ?? ""}
          onChange={(e) => set({ language: (e.target.value || null) as MaterialLanguage | null })}
          className="field"
        >
          <option value="">Detect from the text</option>
          {LANGUAGES.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

/** "Save to My courses" for the chosen course, so it's offered first next time. */
function MyCourseToggle({
  userId,
  choice,
  university,
}: {
  userId: string;
  choice: Extract<CourseChoice, { kind: "course" }>;
  university: UniversityChoice;
}) {
  const saved = useMyCourses(userId);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (saved.courses === null || saved.error) return null;
  const inList = isMyCourse(saved, choice.course.id);

  async function toggle() {
    setBusy(true);
    setProblem(null);
    const error = inList
      ? await removeFromMyCourses(userId, choice.course.id)
      : await addToMyCourses(userId, {
          ...choice.course,
          university: university.id ? { id: university.id, name: university.name, nameKo: university.nameKo ?? null, verified: true } : null,
        });
    setProblem(error);
    setBusy(false);
  }

  return (
    <p className="mt-1.5 text-xs">
      <button
        type="button"
        onClick={() => void toggle()}
        disabled={busy}
        className="font-medium text-muted underline-offset-2 hover:text-foreground hover:underline disabled:opacity-60"
      >
        {inList ? "★ In My courses · Remove" : "☆ Save to My courses"}
      </button>
      {problem && <span className="ml-2 text-danger">{problem}</span>}
    </p>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-sm font-medium text-danger">
      {message}
    </p>
  );
}
