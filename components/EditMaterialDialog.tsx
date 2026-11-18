"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MATERIAL_TYPES } from "@/lib/constants";
import { notifyMaterialsChanged } from "@/lib/material-events";
import { updateMaterialDetails } from "@/lib/materials";
import { createClient } from "@/lib/supabase/client";
import { SECTORS, type Material, type Sector } from "@/lib/types";
import { refreshUniversities, UniversityOptions } from "@/lib/universities";

/** Edit a material's title, course, university, sector, type and description (its uploader only). */
export default function EditMaterialDialog({ material, onClose }: { material: Material; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [title, setTitle] = useState(material.title);
  const [course, setCourse] = useState(material.course ?? "");
  const [university, setUniversity] = useState(material.university ?? "");
  const [sector, setSector] = useState<Sector>(material.sector);
  const [materialType, setMaterialType] = useState<string>(material.materialType);
  const [description, setDescription] = useState(material.description);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  function problem(): string | null {
    if (!title.trim()) return "Please enter a title.";
    if (title.trim().length > 200) return "Keep the title under 200 characters.";
    if (course.trim().length > 120) return "Keep the course under 120 characters.";
    if (university.trim().length > 160) return "Keep the university under 160 characters.";
    if (!description.trim()) return "Please add a short description.";
    if (description.trim().length > 2000) return "Keep the description under 2000 characters.";
    return null;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const found = problem();
    if (found) return setError(found);
    setBusy(true);
    setError(null);
    try {
      await updateMaterialDetails(createClient(), material.id, { title, course, university, sector, materialType, description });
      notifyMaterialsChanged();
      refreshUniversities();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the changes.");
      setBusy(false);
    }
  }

  const label = "block text-sm font-medium";
  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      onCancel={(e) => (busy ? e.preventDefault() : onClose())}
      onClick={(e) => e.target === e.currentTarget && !busy && onClose()}
      className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-3xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50"
    >
      <form onSubmit={save} noValidate className="space-y-4 p-6">
        <h2 id={`${id}-title`} className="text-lg font-semibold">
          Edit details
        </h2>
        <label className={label}>
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className="field mt-1 w-full font-normal" />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>
            Course <span className="font-normal text-muted">(optional)</span>
            <input value={course} onChange={(e) => setCourse(e.target.value)} maxLength={120} className="field mt-1 w-full font-normal" />
          </label>
          <label className={label}>
            University
            <input
              value={university}
              onChange={(e) => setUniversity(e.target.value)}
              list={`${id}-universities`}
              autoComplete="off"
              maxLength={160}
              className="field mt-1 w-full font-normal"
            />
            <UniversityOptions id={`${id}-universities`} />
          </label>
          <label className={label}>
            Sector
            <select value={sector} onChange={(e) => setSector(e.target.value as Sector)} className="field mt-1 w-full font-normal">
              {SECTORS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            Material type
            <select value={materialType} onChange={(e) => setMaterialType(e.target.value)} className="field mt-1 w-full font-normal">
              {MATERIAL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className={label}>
          Description
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={4} className="field mt-1 w-full font-normal" />
        </label>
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
