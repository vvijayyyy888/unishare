"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { isMaterialType, MATERIAL_TYPES } from "@/lib/constants";
import { formatBytes, MAX_FILE_BYTES, SUPPORTED_UPLOADS_LABEL, UPLOAD_ACCEPT } from "@/lib/file-types";
import { roleLabel } from "@/lib/format";
import { uploadsLeftToday } from "@/lib/storage-upload";
import { SECTORS, type MaterialType, type Sector, type Visibility } from "@/lib/types";
import { addToBatch, BATCH_LIMITS, batchSummary, filesFromDrop, titleFromFileName, type BatchItem, type IncomingFile } from "@/lib/upload-batch";
import { displayName, useAuth } from "./AuthProvider";
import { useAccountStatus } from "@/lib/account-status";
import { courseChoiceLabel, getCourse, getUniversity } from "@/lib/courses";
import { createClient } from "@/lib/supabase/client";
import CourseFields, { courseFieldsDefaults, courseFieldsErrors, type CourseFieldsValue } from "./CourseFields";
import { useUploadManager, type NewUpload } from "./UploadManager";
import { VISIBILITY_INFO, VisibilityIcon } from "./Visibility";

const labelClass = "mb-1.5 block text-sm font-semibold";
const hintClass = "mt-1 text-xs text-muted";

type Errors = Partial<Record<"title" | "materialType" | "course" | "university" | "professor" | "description" | "file" | "consent", string>>;
type Mode = "one" | "separate";
/** Per-file settings in "each file as its own material" mode; unset fields follow the batch. */
type Override = { sector?: Sector; materialType?: MaterialType; visibility?: Visibility };

export default function UploadForm() {
  const router = useRouter();
  const { auth } = useAuth();
  const uploads = useUploadManager();
  const [items, setItems] = useState<BatchItem[]>([]);
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  const [mode, setMode] = useState<Mode>("one");
  const [modeChosen, setModeChosen] = useState(false);
  const [title, setTitle] = useState("");
  // University, course, professor, year, term, language. Until the uploader changes one, they
  // follow the profile (which may load after the form): their university, this year and term.
  const [courseEdited, setCourseEdited] = useState<CourseFieldsValue | null>(null);
  const courseDetails = courseEdited ?? courseFieldsDefaults(auth.status === "signedIn" ? auth.profile : null);
  const [sector, setSector] = useState<Sector>(SECTORS[0]);
  const params = useSearchParams();
  // No default: the uploader must choose one, unless a link preselects it (/upload?type=Book).
  const preselected = params.get("type");
  // "Upload one" from an empty Browse search: /upload?course=<id> starts on that course.
  const preselectedCourse = params.get("course");
  useEffect(() => {
    if (!preselectedCourse || !/^[0-9a-f-]{36}$/i.test(preselectedCourse)) return;
    let cancelled = false;
    const supabase = createClient();
    (async () => {
      const course = await getCourse(supabase, preselectedCourse);
      const university = course ? await getUniversity(supabase, course.universityId) : null;
      if (cancelled || !course) return;
      setCourseEdited(
        (prev) =>
          prev ?? {
            ...courseFieldsDefaults(null),
            university: university ? { id: university.id, name: university.name, nameKo: university.nameKo } : null,
            course: { kind: "course", course },
          },
      );
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [preselectedCourse]);
  const [materialType, setMaterialType] = useState<MaterialType | "">(() => (isMaterialType(preselected) ? preselected : ""));
  const [description, setDescription] = useState("");
  // Sharing is the point of the app, so new materials are public unless the uploader chooses otherwise.
  const [visibility, setVisibility] = useState<Visibility>("public");
  // "I have the right to share these files and I agree to the rules": required, saved as consent_at.
  const [consent, setConsent] = useState(false);
  const account = useAccountStatus(auth.status === "signedIn" ? auth.user.id : null);
  const blocked = !!account?.uploadsBlocked;
  const [reading, setReading] = useState<string | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [started, setStarted] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  const valid = items.filter((i) => !i.error && i.blob && i.type);
  const summary = batchSummary(items);
  const several = valid.length > 1;
  const effectiveMode: Mode = several ? mode : "one";

  async function add(incoming: IncomingFile[]) {
    if (!incoming.length) return;
    setStarted(null);
    setErrors((e) => ({ ...e, file: undefined }));
    setReading("Checking files…");
    try {
      const result = await addToBatch(items, incoming, setReading);
      setItems(result.items);
      setNotices(result.notices);
      const usable = result.items.filter((i) => !i.error);
      // Until the student picks: one material for a single ZIP's contents, separate materials for loose files.
      if (!modeChosen && usable.length > 1) {
        const zips = new Set(usable.map((i) => i.zipName ?? ""));
        setMode(zips.size === 1 && !zips.has("") ? "one" : "separate");
      }
      if (!title.trim() && usable[0]) setTitle(titleFromFileName(usable[0].zipName ?? usable[0].name));
    } finally {
      setReading(null);
    }
  }

  function remove(id: string) {
    setItems((list) => list.filter((i) => i.id !== id));
    setNotices([]);
  }

  function move(id: string, to: number) {
    setItems((list) => {
      const from = list.findIndex((i) => i.id === id);
      if (from < 0 || to < 0 || to >= list.length || from === to) return list;
      const next = [...list];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  }

  function validate(): Errors {
    const e: Errors = {};
    if (!valid.length) e.file = reading ? "Please wait until the files have been checked." : items.length ? "None of the chosen files can be uploaded." : "Please choose at least one file.";
    if (effectiveMode === "one") {
      if (!title.trim()) e.title = "Please enter a title.";
      else if (title.trim().length > 200) e.title = "Keep the title under 200 characters.";
    } else if (valid.some((i) => !i.title.trim())) {
      e.file = "Every file needs a title.";
    }
    if (!materialType) e.materialType = "Please choose a material type.";
    Object.assign(e, courseFieldsErrors(courseDetails));
    if (!description.trim()) e.description = "Please add a short description.";
    else if (description.trim().length > 2000) e.description = "Keep the description under 2000 characters.";
    if (!consent) e.consent = "Please confirm you have the right to share these files and agree to the rules.";
    return e;
  }

  async function handleSubmit(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const found = validate();
    setErrors(found);
    setSubmitError(null);
    if (Object.keys(found).length || !materialType) {
      const first = Object.keys(found)[0];
      if (first) document.getElementById(`upload-${first}`)?.focus();
      return;
    }
    if (auth.status !== "signedIn") {
      router.push("/login?next=/upload");
      return;
    }
    if (blocked) {
      setSubmitError("Uploads are blocked on your account. See the rules, or appeal from My uploads.");
      return;
    }

    setSubmitting(true);
    const left = await uploadsLeftToday();
    setSubmitting(false);
    if (left !== null && left < valid.length) {
      setSubmitError(
        left === 0
          ? "You've reached today's upload limit. You can upload more files tomorrow (UTC)."
          : `You can upload ${left} more ${left === 1 ? "file" : "files"} today. Remove some files from the list, or upload the rest tomorrow.`,
      );
      return;
    }

    const { university, course, professor, year, term, language } = courseDetails;
    const shared = {
      universityId: university?.id ?? undefined,
      university: university?.name || undefined,
      courseId: course?.kind === "course" ? course.course.id : undefined,
      course: course?.kind === "course" ? courseChoiceLabel(course) : undefined,
      professorName: professor.trim() || undefined,
      academicYear: year ?? undefined,
      term: term ?? undefined,
      language: language ?? undefined,
      description: description.trim(),
    };
    const file = (i: BatchItem) => ({ name: i.name, type: i.type!, blob: i.blob! });
    const batch: NewUpload[] =
      effectiveMode === "one"
        ? [
            {
              details: { ...shared, title: title.trim(), sector, materialType, visibility },
              // Named after the ZIP when every file came out of the same one.
              zipName: valid.every((i) => i.zipName && i.zipName === valid[0].zipName) ? valid[0].zipName : undefined,
              files: valid.map(file),
            },
          ]
        : valid.map((i) => ({
            details: {
              ...shared,
              title: i.title.trim(),
              sector: overrides[i.id]?.sector ?? sector,
              materialType: overrides[i.id]?.materialType ?? materialType,
              visibility: overrides[i.id]?.visibility ?? visibility,
            },
            files: [file(i)],
          }));
    try {
      uploads.start(batch);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "The upload couldn't start.");
      return;
    }

    setStarted(
      batch.length === 1
        ? `“${batch[0].details.title}” is uploading`
        : `${batch.length} materials are uploading`,
    );
    setItems([]);
    setOverrides({});
    setNotices([]);
    setModeChosen(false);
    setTitle("");
    setCourseEdited(null);
    setDescription("");
    setErrors({});
    if (fileInput.current) fileInput.current.value = "";
    if (folderInput.current) folderInput.current.value = "";
  }

  const errorProps = (key: keyof Errors) =>
    errors[key] ? { "aria-invalid": true as const, "aria-describedby": `upload-${key}-error` } : {};
  const fieldClass = (key?: keyof Errors) => `field ${key && errors[key] ? "border-danger-border" : ""}`;
  const fromInput = (list: FileList | null) =>
    add([...(list ?? [])].map((file) => ({ file, path: file.webkitRelativePath || file.name })));

  return (
    <form onSubmit={handleSubmit} noValidate className="panel space-y-6 p-5 sm:p-6">
      {auth.status === "signedIn" && (
        <p className="rounded-xl bg-subtle px-4 py-2.5 text-sm">
          Uploading as <strong>{displayName(auth)}</strong>
          {auth.profile && <> ({roleLabel[auth.profile.role].toLowerCase()})</>}.{" "}
          <Link href="/profile" className="link">
            Edit profile
          </Link>
        </p>
      )}

      {started && (
        <p role="status" className="rounded-xl border border-border px-4 py-3 text-sm">
          <strong>{started}.</strong> You can keep browsing or upload more; progress is shown in the bottom-right corner.
        </p>
      )}

      {/* ---- Files ---- */}
      <div>
        <p id="upload-files-label" className={labelClass}>
          Files <span className="text-danger" aria-hidden="true">*</span>
        </p>
        <div
          onDragOver={(e) => {
            if (dragging) return;
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={async (e) => {
            if (dragging) return;
            e.preventDefault();
            setDragOver(false);
            await add(await filesFromDrop(e.dataTransfer));
          }}
          className={`rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
            dragOver ? "border-foreground bg-subtle" : errors.file ? "border-danger-border" : "border-field-border"
          }`}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="mx-auto h-8 w-8 text-muted" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 15V4m0 0-4 4m4-4 4 4M4.5 15v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3" />
          </svg>
          <p className="mt-2 text-sm font-medium">Drop files, a folder or a ZIP here</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => fileInput.current?.click()} className="btn-primary px-4 py-2" aria-describedby="upload-files-hint">
              Choose files
            </button>
            <button type="button" onClick={() => folderInput.current?.click()} className="btn-secondary px-4 py-2">
              Choose a folder
            </button>
          </div>
          <input
            id="upload-file"
            ref={fileInput}
            type="file"
            multiple
            accept={UPLOAD_ACCEPT}
            onChange={(e) => {
              void fromInput(e.target.files);
              e.target.value = "";
            }}
            className="sr-only"
            tabIndex={-1}
            aria-labelledby="upload-files-label"
            {...errorProps("file")}
          />
          <input
            ref={folderInput}
            type="file"
            multiple
            {...{ webkitdirectory: "" }}
            onChange={(e) => {
              void fromInput(e.target.files);
              e.target.value = "";
            }}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
          />
          <p id="upload-files-hint" className="mx-auto mt-3 max-w-md text-xs text-muted">
            {SUPPORTED_UPLOADS_LABEL}. Up to {BATCH_LIMITS.maxFiles} files and {formatBytes(BATCH_LIMITS.maxTotalBytes)} at once,{" "}
            {formatBytes(MAX_FILE_BYTES)} each. ZIPs are unpacked; text in images and scanned PDFs is read by AI.
          </p>
        </div>
        {reading && (
          <p role="status" className="mt-2 flex items-center gap-2 text-sm text-muted">
            <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            {reading}
          </p>
        )}
        <FieldError id="upload-file-error" message={errors.file} />
        {notices.length > 0 && (
          <ul role="status" className="mt-3 space-y-1 rounded-xl bg-subtle px-4 py-3 text-sm">
            {notices.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
      </div>

      {items.length > 0 && (
        <div className="space-y-3">
          {several && (
            <fieldset>
              <legend className={labelClass}>How should these be saved?</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(
                  [
                    ["one", "One material with many files", "One title and description; the files stay together, in the order below."],
                    ["separate", "Each file as its own material", "Every file gets its own page; titles come from the file names."],
                  ] as const
                ).map(([value, label, help]) => (
                  <ChoiceCard
                    key={value}
                    name="save-mode"
                    value={value}
                    checked={mode === value}
                    onChange={() => {
                      setMode(value);
                      setModeChosen(true);
                    }}
                    title={label}
                    help={help}
                  />
                ))}
              </div>
            </fieldset>
          )}

          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-semibold" aria-live="polite">
              {summary.count} {summary.count === 1 ? "file" : "files"} · {formatBytes(summary.bytes)}
              {summary.errors > 0 && <span className="font-normal text-danger"> · {summary.errors} can&apos;t be uploaded</span>}
            </p>
            <button
              type="button"
              onClick={() => {
                setItems([]);
                setNotices([]);
                setOverrides({});
              }}
              className="text-xs font-semibold text-muted underline-offset-2 hover:text-foreground hover:underline"
            >
              Clear all
            </button>
          </div>

          <ol className="divide-y divide-border rounded-2xl border border-border" aria-label="Files to upload">
            {items.map((item, index) => (
              <li
                key={item.id}
                draggable={items.length > 1}
                onDragStart={(e) => {
                  setDragging(item.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  if (!dragging) return;
                  e.preventDefault();
                  if (dragging !== item.id) move(dragging, index);
                }}
                onDragEnd={() => setDragging(null)}
                className={`px-3 py-3 sm:px-4 ${dragging === item.id ? "opacity-50" : ""}`}
              >
                <div className="flex items-center gap-3">
                  {items.length > 1 && (
                    <span aria-hidden="true" className="hidden cursor-grab text-muted sm:block" title="Drag to reorder">
                      ⋮⋮
                    </span>
                  )}
                  <TypeBadge type={item.type} />
                  <div className="min-w-0 flex-1">
                    {effectiveMode === "separate" && !item.error ? (
                      <>
                        <label htmlFor={`title-${item.id}`} className="sr-only">
                          Title for {item.name}
                        </label>
                        <input
                          id={`title-${item.id}`}
                          value={item.title}
                          maxLength={200}
                          onChange={(e) => setItems((list) => list.map((i) => (i.id === item.id ? { ...i, title: e.target.value } : i)))}
                          className="field h-9 rounded-lg px-3 py-1 text-sm font-medium"
                        />
                        <p className="mt-1 truncate text-xs text-muted" title={item.name}>
                          {item.name} · {formatBytes(item.size)}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="truncate text-sm font-medium" title={item.name}>
                          {item.name}
                        </p>
                        <p className={`text-xs ${item.error ? "text-danger" : "text-muted"}`}>{item.error ?? formatBytes(item.size)}</p>
                      </>
                    )}
                  </div>
                  {items.length > 1 && (
                    <div className="flex shrink-0 flex-col">
                      <button type="button" onClick={() => move(item.id, index - 1)} disabled={index === 0} aria-label={`Move ${item.name} up`} className="grid h-5 w-7 place-items-center rounded text-muted hover:bg-subtle disabled:opacity-30">
                        ▴
                      </button>
                      <button type="button" onClick={() => move(item.id, index + 1)} disabled={index === items.length - 1} aria-label={`Move ${item.name} down`} className="grid h-5 w-7 place-items-center rounded text-muted hover:bg-subtle disabled:opacity-30">
                        ▾
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => remove(item.id)}
                    aria-label={`Remove ${item.name}`}
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted hover:bg-subtle hover:text-foreground"
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M6 6l12 12M18 6 6 18" />
                    </svg>
                  </button>
                </div>
                {effectiveMode === "separate" && !item.error && (
                  <OverrideControls
                    id={item.id}
                    value={overrides[item.id] ?? {}}
                    onChange={(o) => setOverrides((all) => ({ ...all, [item.id]: o }))}
                  />
                )}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* ---- Details ---- */}
      {effectiveMode === "one" && (
        <div>
          <label htmlFor="upload-title" className={labelClass}>
            Title <span className="text-danger" aria-hidden="true">*</span>
          </label>
          <input
            id="upload-title"
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Week 4 — Sorting Algorithms"
            className={fieldClass("title")}
            {...errorProps("title")}
          />
          <FieldError id="upload-title-error" message={errors.title} />
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="upload-materialType" className={labelClass}>
            Material type <span className="text-danger" aria-hidden="true">*</span>
          </label>
          <select
            id="upload-materialType"
            required
            value={materialType}
            onChange={(e) => {
              setMaterialType(e.target.value as MaterialType | "");
              if (e.target.value) setErrors((prev) => ({ ...prev, materialType: undefined }));
            }}
            className={`${fieldClass("materialType")} ${materialType ? "" : "text-placeholder"}`}
            {...errorProps("materialType")}
          >
            <option value="" disabled>
              Choose a type…
            </option>
            {MATERIAL_TYPES.map((t) => (
              <option key={t} value={t} className="text-foreground">
                {t}
              </option>
            ))}
          </select>
          <FieldError id="upload-materialType-error" message={errors.materialType} />
        </div>
        <div>
          <label htmlFor="upload-sector" className={labelClass}>
            Sector
          </label>
          <select id="upload-sector" value={sector} onChange={(e) => setSector(e.target.value as Sector)} className={fieldClass()}>
            {SECTORS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <CourseFields
          idPrefix="upload"
          value={courseDetails}
          onChange={(next) => {
            setCourseEdited(next);
            if (next.course) setErrors((prev) => ({ ...prev, course: undefined }));
          }}
          errors={{ university: errors.university, course: errors.course, professor: errors.professor }}
          labelClass={labelClass}
        />
      </div>
      {effectiveMode === "separate" && <p className={`${hintClass} -mt-3`}>University, course, professor, year, term and language apply to every material in this batch.</p>}

      <div>
        <label htmlFor="upload-description" className={labelClass}>
          Description <span className="text-danger" aria-hidden="true">*</span>
        </label>
        <textarea
          id="upload-description"
          required
          rows={4}
          maxLength={2000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What does this material cover, and who is it for?"
          className={fieldClass("description")}
          {...errorProps("description")}
        />
        {effectiveMode === "separate" && <p className={hintClass}>Used for every material in this batch.</p>}
        <FieldError id="upload-description-error" message={errors.description} />
      </div>

      <fieldset>
        <legend className={labelClass}>Visibility{effectiveMode === "separate" && <span className="font-normal text-muted"> (for every file unless changed above)</span>}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(["public", "private"] as const).map((v) => (
            <ChoiceCard
              key={v}
              name="visibility"
              value={v}
              checked={visibility === v}
              onChange={() => setVisibility(v)}
              title={VISIBILITY_INFO[v].label}
              help={VISIBILITY_INFO[v].description}
              icon={<VisibilityIcon visibility={v} className="h-4 w-4" />}
            />
          ))}
        </div>
      </fieldset>

      <div>
        <label className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3 text-sm ${errors.consent ? "border-danger-border" : "border-border"}`}>
          <input
            id="upload-consent"
            type="checkbox"
            checked={consent}
            onChange={(e) => {
              setConsent(e.target.checked);
              if (e.target.checked) setErrors((er) => ({ ...er, consent: undefined }));
            }}
            aria-invalid={!!errors.consent}
            aria-describedby={errors.consent ? "upload-consent-error" : undefined}
            className="mt-0.5 h-4 w-4 accent-[var(--color-primary)]"
          />
          <span>
            I have the right to share these files and I agree to the{" "}
            <Link href="/rules" target="_blank" className="link">
              community rules
            </Link>
            .
          </span>
        </label>
        <FieldError id="upload-consent-error" message={errors.consent} />
      </div>

      {blocked && (
        <p role="alert" className="rounded-xl border-l-4 border-danger-border bg-danger-soft px-4 py-3 text-sm">
          Uploads are blocked on your account after repeated rule violations. Read the{" "}
          <Link href="/rules" className="link">
            rules
          </Link>
          , or appeal a decision from{" "}
          <Link href="/my-uploads" className="link">
            My uploads
          </Link>
          .
        </p>
      )}

      {submitError && (
        <p role="alert" className="rounded-xl border-l-4 border-danger-border bg-danger-soft px-4 py-3 text-sm">
          {submitError}
        </p>
      )}

      <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center sm:justify-end">
        <button type="button" onClick={() => router.push("/browse")} className="btn-secondary">
          Cancel
        </button>
        <button type="submit" disabled={auth.status === "loading" || !!reading || submitting || blocked} className="btn-primary px-5 py-2.5">
          {submitLabel(effectiveMode, valid.length, visibility)}
        </button>
      </div>
    </form>
  );
}

function submitLabel(mode: Mode, count: number, visibility: Visibility) {
  if (mode === "separate" && count > 1) return `Upload ${count} materials`;
  return visibility === "public" ? "Publish publicly" : "Save privately";
}

function ChoiceCard({
  name,
  value,
  checked,
  onChange,
  title,
  help,
  icon,
}: {
  name: string;
  value?: string;
  checked: boolean;
  onChange: () => void;
  title: string;
  help: string;
  icon?: React.ReactNode;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-foreground ${
        checked ? "border-foreground bg-subtle" : "border-border hover:bg-subtle"
      }`}
    >
      <input type="radio" name={name} value={value ?? title} checked={checked} onChange={onChange} className="sr-only" />
      <span
        aria-hidden="true"
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${checked ? "bg-primary text-on-primary" : "bg-subtle text-muted"}`}
      >
        {icon ?? <span className={`h-3 w-3 rounded-full ${checked ? "bg-on-primary" : "border-2 border-current"}`} />}
      </span>
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-sm text-muted">{help}</span>
      </span>
    </label>
  );
}

function OverrideControls({ id, value, onChange }: { id: string; value: Override; onChange: (o: Override) => void }) {
  const changed = Object.values(value).some(Boolean);
  return (
    <details className="mt-2 sm:ml-[4.25rem]" open={changed || undefined}>
      <summary className="cursor-pointer text-xs font-semibold text-muted hover:text-foreground">
        {changed ? "Custom settings for this file" : "Change sector, type or visibility for this file"}
      </summary>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <SmallSelect id={`sector-${id}`} label="Sector" value={value.sector ?? ""} onChange={(v) => onChange({ ...value, sector: (v || undefined) as Sector | undefined })} options={SECTORS} />
        <SmallSelect id={`type-${id}`} label="Material type" value={value.materialType ?? ""} onChange={(v) => onChange({ ...value, materialType: (v || undefined) as MaterialType | undefined })} options={MATERIAL_TYPES} />
        <SmallSelect id={`visibility-${id}`} label="Visibility" value={value.visibility ?? ""} onChange={(v) => onChange({ ...value, visibility: (v || undefined) as Visibility | undefined })} options={["public", "private"]} labels={{ public: "Public", private: "Private" }} />
      </div>
    </details>
  );
}

function SmallSelect({
  id,
  label,
  value,
  onChange,
  options,
  labels,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: readonly string[];
  labels?: Record<string, string>;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-0.5 block text-xs text-muted">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="field h-9 rounded-lg px-2 py-1 text-sm">
        <option value="">Same as batch</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {labels?.[o] ?? o}
          </option>
        ))}
      </select>
    </div>
  );
}

function TypeBadge({ type }: { type: BatchItem["type"] }) {
  return (
    <span
      aria-hidden="true"
      className={`grid h-9 w-11 shrink-0 place-items-center rounded-lg text-[0.65rem] font-bold uppercase tracking-wide ${
        type ? "bg-subtle text-foreground" : "bg-danger-soft text-danger"
      }`}
    >
      {type ?? "!"}
    </span>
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
