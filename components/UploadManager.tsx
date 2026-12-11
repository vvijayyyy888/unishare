"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { reportActivity } from "@/lib/activity-client";
import { extractText } from "@/lib/extract-text";
import { hasPreview, requestPreview } from "@/lib/file-preview";
import { FILE_TYPE_INFO, FileProblem, type ContentFileType } from "@/lib/file-types";
import { notifyMaterialsChanged } from "@/lib/material-events";
import { requestIndexing } from "@/lib/material-indexing";
import { requestSearchEmbedding } from "@/lib/search-embedding-request";
import { showNewUploads } from "@/lib/new-uploads";
import { refreshUniversities } from "@/lib/universities";
import { BUCKET, dbError, MAX_TEXT_CHARS } from "@/lib/materials";
import { UploadError, uploadToStorage } from "@/lib/storage-upload";
import { createClient } from "@/lib/supabase/client";
import { RETRIEVAL_MIN_CHARS } from "@/lib/tutor-limits";
import type { MaterialLanguage, MaterialType, Sector, Term, Visibility } from "@/lib/types";
import { useAuth } from "./AuthProvider";
import UploadPanel from "./UploadPanel";
import UploadToast, { type UploadToastState } from "./UploadToast";

// Uploads run here, outside any page, so they keep going while the student
// moves around the app. Each upload becomes one material with one or more
// files. Files are uploaded to Storage one at a time; as each one lands, its
// text is extracted in the background (OCR for images and scanned PDFs)
// without holding up the next upload. Once all of a material's files are
// ready, it is saved, and PowerPoint/Word previews are started on the server
// (the material page shows their progress, not the upload panel).

/**
 * queued     waiting its turn to upload
 * uploading  being uploaded (one file at a time)
 * uploaded   in Storage, waiting for text extraction
 * extracting reading its text in the background
 * done       uploaded and its text read
 */
export type FileStatus = "queued" | "uploading" | "uploaded" | "extracting" | "done" | "failed" | "cancelled";
export type JobPhase = "running" | "waiting" | "saving" | "done" | "failed" | "cancelled";

export interface UploadFileItem {
  id: string;
  /** File name; for ZIP uploads the path inside the ZIP ("week1/slides.pptx"). */
  name: string;
  type: ContentFileType;
  size: number;
  blob: Blob;
  storagePath: string;
  status: FileStatus;
  /** Why it failed, kept short. */
  error?: string;
  uploaded: boolean;
  text: string;
}

export interface MaterialDetails {
  title: string;
  /** A course from the list. Empty: "Not for a specific course". */
  courseId?: string;
  /** The course as shown; saved as text only when the database has no course links yet. */
  course?: string;
  /** A university from the list. Empty (with no name either): the database uses the uploader's. */
  universityId?: string;
  /** The university's name: saved as text when it has no id (the database links it if it can). */
  university?: string;
  professorName?: string;
  academicYear?: number;
  term?: Term;
  /** Empty: detected from the text. */
  language?: MaterialLanguage;
  sector: Sector;
  materialType: MaterialType;
  description: string;
  visibility: Visibility;
}

export interface UploadJob {
  id: string;
  /** Materials started together (one Upload click) share a batch. */
  batchId: string;
  details: MaterialDetails;
  /** Set when the files came from a ZIP: the material is named after it. */
  zipName?: string;
  files: UploadFileItem[];
  phase: JobPhase;
  materialId?: string;
  error?: string;
  /** All its files are uploaded and the panel has gone away for it. */
  panelDone: boolean;
}

export interface NewUpload {
  details: MaterialDetails;
  zipName?: string;
  files: { name: string; type: ContentFileType; blob: Blob }[];
}

interface UploadManagerValue {
  jobs: UploadJob[];
  /** One upload, or a batch: each NewUpload becomes one material. */
  start(uploads: NewUpload | NewUpload[]): void;
  /** Retry a failed file, or saving a material that failed to save. */
  retry(jobId: string, fileId: string): void;
  /** Drop a failed file (the rest of its material is still saved), or a material that failed to save. */
  dismiss(jobId: string, fileId: string): void;
  /** The panel finished showing "Uploaded" for these materials. */
  panelFinished(jobIds: string[]): void;
}

const UploadManagerContext = createContext<UploadManagerValue | null>(null);

export function useUploadManager(): UploadManagerValue {
  const value = useContext(UploadManagerContext);
  if (!value) throw new Error("useUploadManager must be used inside <UploadManagerProvider>");
  return value;
}

/** Uploads run one after another; the next starts the moment the previous one ends. */
const UPLOAD_CONCURRENCY = 1;
/** Text extraction runs in the background, a couple of files at a time. */
const EXTRACT_CONCURRENCY = 2;

/** A file, or the material it belongs to, needs the student (Retry or Dismiss). */
export const needsAttention = (job: UploadJob, file: UploadFileItem) => file.status === "failed" || job.phase === "failed";

// ".preview.pdf" is reserved for the server-made previews of Office files.
const safeName = (name: string) =>
  (name.split("/").pop() ?? name).replace(/[^\w.-]+/g, "_").replace(/\.preview\.pdf$/i, "-preview.pdf").slice(-80) || "file";

/** Failure messages stay short in the panel. */
const shortError = (err: unknown) => {
  const message = err instanceof FileProblem || err instanceof UploadError || err instanceof Error ? err.message : "";
  if (/session has ended|log in/i.test(message)) return "Log in again, then retry.";
  if (/upload limit/i.test(message)) return "Daily upload limit reached.";
  if (/connection|interrupted|reach/i.test(message)) return "Connection lost.";
  if (/renamed or damaged|password|old Office|isn't a supported|empty/i.test(message)) return "File can't be read.";
  if (/permission|row-level|policy|blocked/i.test(message)) return "Uploads aren't allowed on this account.";
  return "Upload failed.";
};

export default function UploadManagerProvider({ children }: { children: ReactNode }) {
  const { auth } = useAuth();
  const router = useRouter();
  const [jobs, setJobs] = useState<UploadJob[]>([]);
  const jobsRef = useRef<UploadJob[]>([]);
  const controllers = useRef(new Map<string, AbortController>());
  const handledBatches = useRef(new Set<string>());
  const onCommit = useRef<(next: UploadJob[]) => void>(() => {});
  const [toast, setToast] = useState<UploadToastState | null>(null);
  const userId = auth.status === "signedIn" ? auth.user.id : null;

  const commit = useCallback((next: UploadJob[]) => {
    jobsRef.current = next;
    setJobs(next);
    onCommit.current(next);
  }, []);
  const getJob = (jobId: string) => jobsRef.current.find((j) => j.id === jobId);
  const getFile = (jobId: string, fileId: string) => getJob(jobId)?.files.find((f) => f.id === fileId);
  const patchJob = useCallback(
    (jobId: string, patch: Partial<UploadJob>) => commit(jobsRef.current.map((j) => (j.id === jobId ? { ...j, ...patch } : j))),
    [commit],
  );
  const patchFile = useCallback(
    (jobId: string, fileId: string, patch: Partial<UploadFileItem>) =>
      commit(
        jobsRef.current.map((j) =>
          j.id === jobId ? { ...j, files: j.files.map((f) => (f.id === fileId ? { ...f, ...patch } : f)) } : j,
        ),
      ),
    [commit],
  );

  const removeStored = (paths: string[]) => {
    if (paths.length) void createClient().storage.from(BUCKET).remove(paths);
  };

  // ---- Saving: once every file is done (or dropped), save the material ----

  async function publish(jobId: string) {
    const job = getJob(jobId);
    if (!job || !userId) return;
    const done = job.files.filter((f) => f.status === "done");
    patchJob(jobId, { phase: "saving", error: undefined });

    const multi = !!job.zipName || done.length > 1;
    const combined = multi
      ? done.map((f) => `# File: ${f.name}\n\n${f.text.trim() || "(No text could be extracted from this file.)"}`).join("\n\n")
      : done[0].text;
    const supabase = createClient();
    try {
      // The uploader ticked "I have the right to share these files and I agree to the rules"
      // (the form can't be sent without it); the database records the time it was saved.
      const d = job.details;
      const base = {
          title: d.title,
          course: d.course || null,
          sector: d.sector,
          material_type: d.materialType,
          description: d.description,
          visibility: d.visibility,
          extracted_text: combined.slice(0, MAX_TEXT_CHARS),
          file_path: done[0].storagePath,
          file_name: job.zipName ?? done[0].name,
          file_size: done.reduce((sum, f) => sum + f.size, 0),
          uploader_id: userId,
      };
      const row = { ...base, consent_at: new Date().toISOString() };
      // Course, university and the rest (add_courses.sql). The database fills in the course
      // and university names, and the language when it's left to be detected.
      const linked = {
        ...row,
        university_id: d.universityId ?? null,
        ...(d.universityId ? {} : { university: d.university || null }),
        course_id: d.courseId ?? null,
        professor_name: d.professorName || null,
        academic_year: d.academicYear ?? null,
        term: d.term ?? null,
        language: d.language ?? null,
      };
      let inserted = await supabase.from("materials").insert(linked).select("id").single();
      // Older databases: before add_courses.sql the course and university are saved as text;
      // before add_moderation.sql there's no consent_at column either.
      if (inserted.error?.code === "PGRST204" && /university_id|course_id|professor_name|academic_year|term|language/.test(inserted.error.message)) {
        console.warn("[upload] course columns are missing; run supabase/migrations/add_courses.sql.");
        inserted = await supabase.from("materials").insert({ ...row, university: d.university || null }).select("id").single();
      }
      if (inserted.error && (inserted.error.code === "PGRST204" || /consent_at/.test(inserted.error.message))) {
        console.warn("[upload] consent_at is missing; run supabase/migrations/add_moderation.sql.");
        inserted = await supabase.from("materials").insert(base).select("id").single();
      }
      const { data, error } = inserted;
      if (error) throw dbError(error, "Saving the material failed");

      const { data: rows, error: filesError } = await supabase
        .from("material_files")
        .insert(
          done.map((f, i) => ({
            material_id: data.id,
            file_name: f.name.slice(-255),
            file_type: f.type,
            file_path: f.storagePath,
            size_bytes: f.size,
            extracted_text: f.text.slice(0, MAX_TEXT_CHARS),
            sort_order: i,
          })),
        )
        .select("id, sort_order");
      if (filesError) {
        const tableMissing = filesError.code === "PGRST205" || /material_files.*(schema cache|does not exist)|find the table/i.test(filesError.message);
        // A single file doesn't need the file table: the material row already points at it.
        if (tableMissing && done.length === 1) {
          console.warn("[upload] material_files is missing; run supabase/migrations/add_material_files.sql for multi-file uploads.");
        } else {
          await supabase.from("materials").delete().eq("id", data.id);
          throw tableMissing
            ? new Error("ZIP uploads need a database update. Run supabase/migrations/add_material_files.sql.")
            : dbError(filesError, "Saving the files failed");
        }
      }
      patchJob(jobId, { phase: "done", materialId: data.id });
      reportActivity("upload", data.id);
      // New material: lists reload (they read in the browser) and server-rendered pages refetch.
      notifyMaterialsChanged();
      refreshUniversities();
      router.refresh();
      // PowerPoint and Word previews are made on the server in the background; the material
      // page shows their progress. No study tool runs here: they only run on Generate.
      for (const row of rows ?? []) {
        const f = done[row.sort_order];
        if (f && hasPreview(f.type)) void requestPreview(data.id, row.id);
      }
      // A long material is also prepared for the tutor's search, in the background: its text goes to Gemini to be
      // embedded. That takes none of the student's AI uses (a site-wide cap applies).
      if (combined.length >= RETRIEVAL_MIN_CHARS) requestIndexing(data.id);
      // A public material is also described to Gemini for Browse's meaning search (the server checks it is public).
      requestSearchEmbedding(data.id);
    } catch (err) {
      console.error("[upload] saving failed", err);
      patchJob(jobId, { phase: "failed", error: "Couldn't save." });
    }
  }

  /** After a file's text is read (or it fails, or is dropped): save, wait for the student, or give up. */
  function settle(jobId: string) {
    const job = getJob(jobId);
    if (!job || (job.phase !== "running" && job.phase !== "waiting")) return;
    if (job.files.some((f) => f.status !== "done" && f.status !== "failed" && f.status !== "cancelled")) return;
    if (job.files.some((f) => f.status === "failed")) {
      patchJob(jobId, { phase: "waiting" });
      return;
    }
    if (!job.files.some((f) => f.status === "done")) {
      patchJob(jobId, { phase: "cancelled" });
      return;
    }
    void publish(jobId);
  }

  // ---- One file: upload (one at a time), then read its text in the background ----

  async function uploadFile(jobId: string, fileId: string) {
    const controller = new AbortController();
    controllers.current.set(fileId, controller);
    const file = getFile(jobId, fileId)!;
    try {
      await uploadToStorage({ path: file.storagePath, file: file.blob, contentType: FILE_TYPE_INFO[file.type].mime, signal: controller.signal });
      patchFile(jobId, fileId, { status: "uploaded", uploaded: true });
    } catch (err) {
      console.warn("[upload] upload failed", file.name, err);
      patchFile(jobId, fileId, { status: "failed", error: shortError(err) });
      settle(jobId);
    } finally {
      controllers.current.delete(fileId);
      pump();
    }
  }

  async function extractFile(jobId: string, fileId: string) {
    const file = getFile(jobId, fileId)!;
    const signal = new AbortController().signal;
    try {
      const extracted = await extractText(file.blob, file.name, file.type, { signal });
      let text = extracted.text;
      if (extracted.needsOcr) {
        try {
          text = await recogniseText(file.storagePath, signal);
        } catch (err) {
          // The file itself is fine; only its text is missing, so it's still published.
          console.warn("[upload] text recognition failed", file.name, err);
        }
      }
      patchFile(jobId, fileId, { status: "done", text });
    } catch (err) {
      console.warn("[upload] text extraction failed", file.name, err);
      patchFile(jobId, fileId, { status: "failed", error: shortError(err) });
    } finally {
      pump();
      settle(jobId);
    }
  }

  /** Start the next upload (one at a time) and the next text extractions (a couple at a time). */
  function pump() {
    const all = jobsRef.current.flatMap((j) => j.files.map((f) => ({ job: j, file: f })));
    let uploading = all.filter(({ file }) => file.status === "uploading").length;
    let extracting = all.filter(({ file }) => file.status === "extracting").length;
    for (const { job, file } of all) {
      if (file.status === "queued" && uploading < UPLOAD_CONCURRENCY) {
        uploading++;
        // Marked before the async work, so the next pump doesn't start it twice.
        patchFile(job.id, file.id, { status: "uploading", error: undefined });
        void uploadFile(job.id, file.id);
      } else if (file.status === "uploaded" && extracting < EXTRACT_CONCURRENCY) {
        extracting++;
        patchFile(job.id, file.id, { status: "extracting" });
        void extractFile(job.id, file.id);
      }
    }
  }

  // ---- After the panel has gone: open the new material(s), or tell the student where they are ----

  /**
   * A batch is finished when the panel has gone for it (every file uploaded)
   * and every material in it is saved (or was dropped). Students still on the
   * Upload page are taken to the material, or to My uploads when the batch made
   * several materials; anyone who moved on gets a toast instead.
   */
  function checkBatches(next: UploadJob[]) {
    const batches = new Map<string, UploadJob[]>();
    for (const job of next) batches.set(job.batchId, [...(batches.get(job.batchId) ?? []), job]);
    for (const [batchId, batch] of batches) {
      if (handledBatches.current.has(batchId)) continue;
      const saved = batch.filter((j) => j.materialId && j.phase === "done" && j.panelDone);
      const settled = batch.every((j) => j.phase === "cancelled" || saved.includes(j));
      if (!settled || !saved.length) continue;
      handledBatches.current.add(batchId);
      const ids = saved.map((j) => j.materialId!);
      // Read where the student is right now (the provider wraps every page, so it doesn't
      // subscribe to the pathname: that would make every route dynamic).
      if (window.location.pathname === "/upload") {
        openNewUploads(ids);
      } else {
        setToast({
          id: batchId,
          materialIds: ids,
          message: ids.length === 1 ? `“${saved[0].details.title}” is uploaded.` : `${ids.length} materials are uploaded.`,
        });
      }
    }
  }

  useEffect(() => {
    onCommit.current = checkBatches;
  });

  /** One new material: its page. Several: My uploads, with the new ones highlighted. */
  function openNewUploads(materialIds: string[]) {
    if (materialIds.length === 1) {
      router.push(`/materials/${materialIds[0]}?from=mine`);
      return;
    }
    showNewUploads(materialIds);
    if (window.location.pathname !== "/my-uploads") router.push("/my-uploads");
  }

  // ---- Actions ----

  function start(input: NewUpload | NewUpload[]) {
    if (!userId) throw new Error("Please log in to upload.");
    const uploads = Array.isArray(input) ? input : [input];
    const batchId = crypto.randomUUID();
    const added: UploadJob[] = uploads.map((upload) => {
      const jobId = crypto.randomUUID();
      const folder = `${userId}/${jobId}`;
      return {
        id: jobId,
        batchId,
        details: upload.details,
        zipName: upload.zipName,
        phase: "running",
        panelDone: false,
        files: upload.files.map((f, i) => ({
          id: crypto.randomUUID(),
          name: f.name,
          type: f.type,
          size: f.blob.size,
          blob: f.blob,
          storagePath: `${folder}/${i + 1}-${safeName(f.name)}`,
          status: "queued",
          uploaded: false,
          text: "",
        })),
      };
    });
    // Finished uploads make room for the new ones; anything still working or failed stays.
    commit([...jobsRef.current.filter((j) => j.phase !== "done" && j.phase !== "cancelled"), ...added]);
    pump();
  }

  function retry(jobId: string, fileId: string) {
    const job = getJob(jobId);
    const file = getFile(jobId, fileId);
    if (!job || !file) return;
    if (job.phase === "failed") {
      void publish(jobId);
      return;
    }
    if (file.status !== "failed") return;
    // Already in Storage: only its text needs reading again.
    patchFile(jobId, fileId, { status: file.uploaded ? "uploaded" : "queued", error: undefined });
    // Back in the panel, so the retried file shows its spinner and check again.
    patchJob(jobId, { phase: "running", panelDone: false });
    pump();
  }

  function dismiss(jobId: string, fileId: string) {
    const job = getJob(jobId);
    const file = getFile(jobId, fileId);
    if (!job || !file) return;
    if (job.phase === "failed") {
      // The material couldn't be saved: drop it, and its stored files.
      removeStored(job.files.filter((f) => f.uploaded).map((f) => f.storagePath));
      commit(jobsRef.current.map((j) => (j.id === jobId ? { ...j, phase: "cancelled" as const } : j)));
      return;
    }
    if (file.status !== "failed") return;
    if (file.uploaded) removeStored([file.storagePath]);
    patchFile(jobId, fileId, { status: "cancelled", uploaded: false });
    settle(jobId);
  }

  function panelFinished(jobIds: string[]) {
    commit(jobsRef.current.map((j) => (jobIds.includes(j.id) ? { ...j, panelDone: true } : j)));
  }

  // Leaving the page would stop uploads (and text reading) still in progress.
  const busy = jobs.some((j) => j.phase === "running" || j.phase === "saving");
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  // Function identities change every render; the context consumers only call them.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo<UploadManagerValue>(() => ({ jobs, start, retry, dismiss, panelFinished }), [jobs, userId]);

  return (
    <UploadManagerContext.Provider value={value}>
      {children}
      <UploadPanel />
      {toast && (
        <UploadToast
          key={toast.id}
          toast={toast}
          onView={() => {
            setToast(null);
            openNewUploads(toast.materialIds);
          }}
          onClose={() => setToast(null)}
        />
      )}
    </UploadManagerContext.Provider>
  );
}

async function recogniseText(path: string, signal: AbortSignal): Promise<string> {
  let res: Response;
  try {
    res = await fetch("/api/ai/ocr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
      signal,
    });
  } catch (err) {
    if (signal.aborted) throw err;
    throw new Error("Text recognition couldn't be reached.");
  }
  const data = (await res.json().catch(() => null)) as { text?: string; error?: string } | null;
  if (!res.ok) throw new Error(data?.error ?? "Text recognition failed.");
  return data?.text ?? "";
}
