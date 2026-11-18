"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MATERIAL_TYPES } from "@/lib/constants";
import { courseChoiceLabel, getUniversity } from "@/lib/courses";
import { notifyMaterialsChanged } from "@/lib/material-events";
import { updateMaterialDetails } from "@/lib/materials";
import { createClient } from "@/lib/supabase/client";
import { SECTORS, type Material, type Sector } from "@/lib/types";
import { refreshUniversities } from "@/lib/universities";
import CourseFields, { courseFieldsErrors, type CourseFieldsErrors, type CourseFieldsValue } from "./CourseFields";

/** The material's course details as the form shows them. A course typed as text before courses existed stays as it is until changed. */
function courseDetailsOf(material: Material): CourseFieldsValue {
  return {
    university: material.universityId
      ? { id: material.universityId, name: material.university ?? "" }
      : material.university
        ? { id: null, name: material.university }
        : null,
    course: material.courseId
      ? {
          kind: "course",
          // The material's course text is the course's label ("CS201 · Data Structures").
          course: { id: material.courseId, universityId: material.universityId ?? "", code: null, name: material.course ?? "", nameKo: null },
        }
      : material.course
        ? { kind: "legacy", label: material.course }
        : { kind: "none" },
    professor: material.professorName ?? "",
    year: material.academicYear ?? null,
    term: material.term ?? null,
    language: material.language ?? null,
  };
}

/** Edit a material's details (its uploader only): title, course and where it's from, sector, type and description. */
export default function EditMaterialDialog({ material, onClose }: { material: Material; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [title, setTitle] = useState(material.title);
  const [courseDetails, setCourseDetails] = useState<CourseFieldsValue>(() => courseDetailsOf(material));
  const [sector, setSector] = useState<Sector>(material.sector);
  const [materialType, setMaterialType] = useState<string>(material.materialType);
  const [description, setDescription] = useState(material.description);
  const [courseErrors, setCourseErrors] = useState<CourseFieldsErrors>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  // The material only stores the English name: add the Korean one, as the pickers show it.
  useEffect(() => {
    const universityId = material.universityId;
    if (!universityId) return;
    let cancelled = false;
    getUniversity(createClient(), universityId)
      .then((u) => {
        if (cancelled || !u?.nameKo) return;
        setCourseDetails((prev) =>
          prev.university?.id === u.id && !prev.university.nameKo ? { ...prev, university: { ...prev.university, nameKo: u.nameKo } } : prev,
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [material.universityId]);

  function problem(): string | null {
    if (!title.trim()) return "Please enter a title.";
    if (title.trim().length > 200) return "Keep the title under 200 characters.";
    if (!description.trim()) return "Please add a short description.";
    if (description.trim().length > 2000) return "Keep the description under 2000 characters.";
    return null;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const found = problem();
    const fieldErrors = courseFieldsErrors(courseDetails);
    setCourseErrors(fieldErrors);
    if (found || Object.keys(fieldErrors).length) return setError(found ?? "Please check the highlighted fields.");
    setBusy(true);
    setError(null);
    const { university, course, professor, year, term, language } = courseDetails;
    try {
      await updateMaterialDetails(createClient(), material.id, {
        title,
        sector,
        materialType,
        description,
        universityId: university?.id ?? null,
        university: university?.name ?? "",
        // A course typed as text before courses existed stays as it is unless another is chosen.
        courseId: course?.kind === "course" ? course.course.id : course?.kind === "none" ? null : undefined,
        course: course?.kind === "course" ? courseChoiceLabel(course) : "",
        professorName: professor,
        academicYear: year,
        term,
        language,
      });
      notifyMaterialsChanged();
      refreshUniversities();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the changes.");
      setBusy(false);
    }
  }

  const label = "mb-1 block text-sm font-medium";
  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      onCancel={(e) => (busy ? e.preventDefault() : onClose())}
      onClick={(e) => e.target === e.currentTarget && !busy && onClose()}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(44rem,calc(100vw-2rem))] overflow-y-auto rounded-3xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50"
    >
      <form onSubmit={save} noValidate className="space-y-4 p-6">
        <h2 id={`${id}-title`} className="text-lg font-semibold">
          Edit details
        </h2>
        <div>
          <label htmlFor={`${id}-name`} className={label}>
            Title
          </label>
          <input id={`${id}-name`} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className="field" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <CourseFields
            idPrefix={`${id}-details`}
            value={courseDetails}
            onChange={(next) => {
              setCourseDetails(next);
              if (next.course) setCourseErrors((prev) => ({ ...prev, course: undefined }));
            }}
            errors={courseErrors}
            labelClass={label}
          />
          <div>
            <label htmlFor={`${id}-sector`} className={label}>
              Sector
            </label>
            <select id={`${id}-sector`} value={sector} onChange={(e) => setSector(e.target.value as Sector)} className="field">
              {SECTORS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${id}-type`} className={label}>
              Material type
            </label>
            <select id={`${id}-type`} value={materialType} onChange={(e) => setMaterialType(e.target.value)} className="field">
              {MATERIAL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor={`${id}-description`} className={label}>
            Description
          </label>
          <textarea
            id={`${id}-description`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={2000}
            rows={4}
            className="field"
          />
        </div>
        {error && (
          <p role="alert" className="rounded-xl border-l-4 border-danger-border bg-danger-soft px-3 py-2 text-sm">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={busy} aria-busy={busy} className="btn-primary">
            {busy ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
