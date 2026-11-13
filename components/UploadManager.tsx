"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { prefetchSummary } from "@/lib/ai";
import { extractText } from "@/lib/extract-text";
import { fetchPreviewStates, hasPreview, requestPreview, type PreviewState } from "@/lib/file-preview";
import { FILE_TYPE_INFO, FileProblem, type ContentFileType } from "@/lib/file-types";
import { notifyMaterialsChanged } from "@/lib/material-events";
import { BUCKET, dbError, MAX_TEXT_CHARS } from "@/lib/materials";
import { UploadError, uploadToStorage } from "@/lib/storage-upload";
import { createClient } from "@/lib/supabase/client";
import type { MaterialType, Sector, Visibility } from "@/lib/types";
import { useAuth } from "./AuthProvider";
import UploadPanel from "./UploadPanel";

// Uploads run here, outside any page, so they keep going while the student
// moves around the app. Each upload becomes one material with one or more
// files: every file is uploaded to Storage (with real progress), its text is
// extracted (OCR for images and scanned PDFs), and once all files are done the
// material is saved.

/** "converting": published, and a PowerPoint or Word file is being turned into its slide/page preview. */
export type FileStatus = "queued" | "uploading" | "extracting" | "converting" | "done" | "failed" | "cancelled";
/** "converting": the material is saved, and the upload finishes once its previews are ready. */
export type JobPhase = "running" | "waiting" | "saving" | "converting" | "done" | "failed" | "cancelled";

export interface UploadFileItem {
  id: string;
  /** File name; for ZIP uploads the path inside the ZIP ("week1/slides.pptx"). */
  name: string;
  type: ContentFileType;
  size: number;
  blob: Blob;
  storagePath: string;
  status: FileStatus;
  /** 0–1, or null while the step's length is unknown. */
  progress: number | null;
  /** What's happening now, e.g. "Reading text with AI…". */
  step?: string;
  error?: string;
  /** Shown after Done, e.g. when OCR found no text. */
  note?: string;
  uploaded: boolean;
  text: string;
  /** The material_files row, once published. */
  rowId?: string;
  /** PowerPoint and Word files: the server-made PDF preview, after publishing. */
  preview?: PreviewState;
}

export interface MaterialDetails {
  title: string;
  course?: string;
  sector: Sector;
  materialType: MaterialType;
  description: string;
  visibility: Visibility;
}

export interface UploadJob {
  id: string;
  details: MaterialDetails;
  /** Set when the files came from a ZIP: the material is named after it. */
  zipName?: string;
  files: UploadFileItem[];
  phase: JobPhase;
  materialId?: string;
  error?: string;
}

export interface NewUpload {
  details: MaterialDetails;
  zipName?: string;
  files: { name: string; type: ContentFileType; blob: Blob }[];
}

interface UploadManagerValue {
  jobs: UploadJob[];
  /** Status changes, for screen readers. */
  announcement: string;
  busy: boolean;
  /** One upload, or a batch: each NewUpload becomes one material. */
  start(uploads: NewUpload | NewUpload[]): void;
  cancelFile(jobId: string, fileId: string): void;
  retryFile(jobId: string, fileId: string): void;
  retryPublish(jobId: string): void;
  /** Retry every failed file and every material that failed to publish. */
  retryAllFailed(): void;
  /** Remove a material's failed files and publish the rest. */
  publishWithoutFailed(jobId: string): void;
  dismissFinished(): void;
  /** Start the PDF preview of a file again after it failed. */
  retryPreview(jobId: string, fileId: string): void;
}

const UploadManagerContext = createContext<UploadManagerValue | null>(null);

export function useUploadManager(): UploadManagerValue {
  const value = useContext(UploadManagerContext);
  if (!value) throw new Error("useUploadManager must be used inside <UploadManagerProvider>");
  return value;
}

/** Files uploaded at the same time; the rest wait in the queue. */
const CONCURRENCY = 3;
/** Summaries started in the background after publishing, at most this many a minute. */
const MAX_PREFETCH_PER_MINUTE = 3;
/** How often the panel checks on previews being prepared on the server. */
const PREVIEW_POLL_MS = 4000;
const ACTIVE: FileStatus[] = ["queued", "uploading", "extracting"];
export const isActiveFile = (f: UploadFileItem) => ACTIVE.includes(f.status);
export const isFinishedJob = (j: UploadJob) => j.phase === "done" || j.phase === "cancelled" || j.phase === "failed";

// ".preview.pdf" is reserved for the server-made previews of Office files.
const safeName = (name: string) =>
  (name.split("/").pop() ?? name).replace(/[^\w.-]+/g, "_").replace(/\.preview\.pdf$/i, "-preview.pdf").slice(-80) || "file";

export default function UploadManagerProvider({ children }: { children: ReactNode }) {
  const { auth } = useAuth();
  const router = useRouter();
  const [jobs, setJobs] = useState<UploadJob[]>([]);
  const [announcement, setAnnouncement] = useState("");
  const jobsRef = useRef<UploadJob[]>([]);
  const controllers = useRef(new Map<string, AbortController>());
  const prefetchTimes = useRef<number[]>([]);
  const userId = auth.status === "signedIn" ? auth.user.id : null;

  const commit = useCallback((next: UploadJob[]) => {
    jobsRef.current = next;
    setJobs(next);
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

  // ---- Publishing: once every file is done (or removed), save the material ----

  async function publish(jobId: string) {
    const job = getJob(jobId);
    if (!job || !userId) return;
    const done = job.files.filter((f) => f.status === "done");
    patchJob(jobId, { phase: "saving", error: undefined });
    setAnnouncement(`Publishing ${job.details.title}`);

    const multi = !!job.zipName || done.length > 1;
    const combined = multi
      ? done.map((f) => `# File: ${f.name}\n\n${f.text.trim() || "(No text could be extracted from this file.)"}`).join("\n\n")
      : done[0].text;
    const supabase = createClient();
    try {
      const { data, error } = await supabase
        .from("materials")
        .insert({
          title: job.details.title,
          course: job.details.course || null,
          sector: job.details.sector,
          material_type: job.details.materialType,
          description: job.details.description,
          visibility: job.details.visibility,
          extracted_text: combined.slice(0, MAX_TEXT_CHARS),
          file_path: done[0].storagePath,
          file_name: job.zipName ?? done[0].name,
          file_size: done.reduce((sum, f) => sum + f.size, 0),
          uploader_id: userId,
        })
        .select("id")
        .single();
      if (error) throw dbError(error, "Saving the material failed");

      const { data: rows, error: filesError } = await supabase.from("material_files").insert(
        done.map((f, i) => ({
          material_id: data.id,
          file_name: f.name.slice(-255),
          file_type: f.type,
          file_path: f.storagePath,
          size_bytes: f.size,
          extracted_text: f.text.slice(0, MAX_TEXT_CHARS),
          sort_order: i,
        })),
      ).select("id, sort_order");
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
      // Remember each file's row, so its preview can be followed.
      for (const row of rows ?? []) {
        const f = done[row.sort_order];
        if (f) patchFile(jobId, f.id, { rowId: row.id });
      }
      // PowerPoint and Word files: the upload finishes once their slides/pages are ready to show.
      const converting = (rows ?? []).some((row) => done[row.sort_order] && hasPreview(done[row.sort_order].type));
      patchJob(jobId, { phase: converting ? "converting" : "done", materialId: data.id });
      setAnnouncement(converting ? `${job.details.title}: preparing the slides` : `Upload complete: ${job.details.title}`);
      notifyMaterialsChanged();
      // Write the summary now, so it's usually ready when someone opens the material. Each one uses
      // an AI call, so a big batch only prefetches a few; the rest are written when first opened.
      const now = Date.now();
      prefetchTimes.current = prefetchTimes.current.filter((t) => now - t < 60_000);
      if (prefetchTimes.current.length < MAX_PREFETCH_PER_MINUTE) {
        prefetchTimes.current.push(now);
        prefetchSummary(data.id);
      }
      router.refresh();
      if (converting) void startPreviews(jobId);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Saving the material failed.";
      patchJob(jobId, { phase: "failed", error: message });
      setAnnouncement(`Couldn't publish ${job.details.title}: ${message}`);
    }
  }

  /** After a file finishes: publish, wait for the student, or give up. */
  function settle(jobId: string) {
    const job = getJob(jobId);
    if (!job || (job.phase !== "running" && job.phase !== "waiting")) return;
    if (job.files.some(isActiveFile)) return;
    if (job.files.some((f) => f.status === "failed")) {
      patchJob(jobId, { phase: "waiting" });
      return;
    }
    if (!job.files.some((f) => f.status === "done")) {
      patchJob(jobId, { phase: "cancelled" });
      setAnnouncement(`Upload cancelled: ${job.details.title}`);
      return;
    }
    void publish(jobId);
  }

  // ---- Previews: PowerPoint and Word files are converted to PDF on the server ----

  /**
   * Ask the server for each Office file's preview. The server answers at once and converts in
   * the background; the files show "Converting" until the poller below sees them finish.
   */
  async function startPreviews(jobId: string, onlyFileId?: string) {
    const job = getJob(jobId);
    if (!job?.materialId) return;
    const files = job.files.filter((f) => f.status === "done" && f.rowId && hasPreview(f.type) && (!onlyFileId || f.id === onlyFileId));
    if (!files.length) return finishConverting(jobId);
    patchJob(jobId, { phase: "converting" });
    for (const f of files) {
      patchFile(jobId, f.id, { status: "converting", step: f.type === "pptx" ? "Converting slides" : "Converting pages", progress: null, preview: { status: "pending" } });
    }
    for (const f of files) {
      const state = await requestPreview(job.materialId, f.rowId!);
      if (state.status === "pending") continue;
      finishPreview(jobId, f.id, state);
      if (state.status === "none") {
        // Not set up on this server: the rest would say the same.
        for (const other of files) if (getFile(jobId, other.id)?.status === "converting") finishPreview(jobId, other.id, state);
        break;
      }
    }
  }

  /** A file's preview is ready, failed or unavailable: the file is done either way. */
  function finishPreview(jobId: string, fileId: string, state: PreviewState) {
    const file = getFile(jobId, fileId);
    if (!file || file.status !== "converting") return;
    patchFile(jobId, fileId, { status: "done", step: undefined, progress: 1, preview: state });
    if (state.status === "ready") setAnnouncement(`${file.name}: slides ready`);
    if (state.status === "failed") setAnnouncement(`${file.name}: the preview failed. ${state.error ?? ""}`);
    finishConverting(jobId);
  }

  /** Once no file is converting any more, the upload is complete. */
  function finishConverting(jobId: string) {
    const job = getJob(jobId);
    if (!job || job.phase !== "converting" || job.files.some((f) => f.status === "converting")) return;
    patchJob(jobId, { phase: "done" });
    setAnnouncement(`Upload complete: ${job.details.title}`);
    router.refresh();
  }

  function retryPreview(jobId: string, fileId: string) {
    if (getFile(jobId, fileId)?.preview?.status === "failed") void startPreviews(jobId, fileId);
  }

  // While any preview is being prepared, check on it every few seconds.
  const previewsPending = jobs.some((j) => j.files.some((f) => f.preview?.status === "pending"));
  useEffect(() => {
    if (!previewsPending) return;
    const controller = new AbortController();
    const timer = setInterval(async () => {
      const waiting = jobsRef.current.filter((j) => j.materialId && j.files.some((f) => f.preview?.status === "pending"));
      for (const job of waiting) {
        const result = await fetchPreviewStates(job.materialId!, controller.signal);
        if (!result) continue;
        for (const f of job.files) {
          const state = f.rowId ? result.files[f.rowId] : undefined;
          if (f.preview?.status !== "pending" || !state || state.status === "pending") continue;
          finishPreview(job.id, f.id, state);
        }
      }
    }, PREVIEW_POLL_MS);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
    // finishPreview only reads refs and calls stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewsPending]);

  // ---- One file: upload → extract text (→ OCR) ----

  async function runFile(jobId: string, fileId: string) {
    const controller = new AbortController();
    controllers.current.set(fileId, controller);
    const { signal } = controller;
    const file = getFile(jobId, fileId)!;
    let lastProgress = -1;
    const progress = (status: FileStatus, step: string) => (fraction: number) => {
      // Re-render at most once per percent.
      const pct = Math.floor(fraction * 100);
      if (pct === lastProgress) return;
      lastProgress = pct;
      patchFile(jobId, fileId, { status, step, progress: fraction });
    };

    try {
      if (!file.uploaded) {
        patchFile(jobId, fileId, { status: "uploading", step: "Uploading", progress: 0, error: undefined });
        setAnnouncement(`${file.name}: uploading`);
        await uploadToStorage({
          path: file.storagePath,
          file: file.blob,
          contentType: FILE_TYPE_INFO[file.type].mime,
          onProgress: progress("uploading", "Uploading"),
          signal,
        });
        patchFile(jobId, fileId, { uploaded: true });
      }

      lastProgress = -1;
      patchFile(jobId, fileId, { status: "extracting", step: "Extracting text", progress: 0, error: undefined });
      setAnnouncement(`${file.name}: extracting text`);
      const extracted = await extractText(file.blob, file.name, file.type, { signal, onProgress: progress("extracting", "Extracting text") });
      let text = extracted.text;
      let note: string | undefined;
      if (extracted.needsOcr) {
        patchFile(jobId, fileId, { step: "Reading text with AI (OCR)", progress: null });
        setAnnouncement(`${file.name}: reading text with AI`);
        try {
          text = await recogniseText(file.storagePath, signal);
          if (!text) note = "No text was found in this file. It's still shared.";
        } catch (err) {
          if (signal.aborted) throw err;
          // The file itself is fine; only its text is missing, so it's still published.
          note = `${err instanceof Error ? err.message : "Text couldn't be read."} The file is still shared, without text for the AI tools.`;
        }
      }
      patchFile(jobId, fileId, { status: "done", progress: 1, step: undefined, text, note });
      setAnnouncement(`${file.name}: done`);
    } catch (err) {
      if (signal.aborted) {
        const current = getFile(jobId, fileId);
        if (current?.uploaded) removeStored([current.storagePath]);
        patchFile(jobId, fileId, { status: "cancelled", progress: null, step: undefined, uploaded: false });
        setAnnouncement(`${file.name}: cancelled`);
      } else {
        const message =
          err instanceof FileProblem || err instanceof UploadError || err instanceof Error ? err.message : "Something went wrong.";
        patchFile(jobId, fileId, { status: "failed", progress: null, step: undefined, error: message });
        setAnnouncement(`${file.name}: failed. ${message}`);
      }
    } finally {
      controllers.current.delete(fileId);
      pump();
      settle(jobId);
    }
  }

  /** Start queued files, a few at a time. */
  function pump() {
    const all = jobsRef.current.flatMap((j) => j.files.map((f) => ({ job: j, file: f })));
    let running = all.filter(({ file }) => file.status === "uploading" || file.status === "extracting").length;
    for (const { job, file } of all) {
      if (running >= CONCURRENCY) break;
      if (file.status !== "queued" || controllers.current.has(file.id)) continue;
      running++;
      // Mark it started before the async work, so the next pump doesn't start it twice.
      patchFile(job.id, file.id, { status: "uploading", progress: 0, step: "Starting" });
      void runFile(job.id, file.id);
    }
  }

  // ---- Public actions ----

  function start(input: NewUpload | NewUpload[]) {
    if (!userId) throw new Error("Please log in to upload.");
    const uploads = Array.isArray(input) ? input : [input];
    const jobs: UploadJob[] = uploads.map((upload) => {
      const jobId = crypto.randomUUID();
      const folder = `${userId}/${jobId}`;
      return {
        id: jobId,
        details: upload.details,
        zipName: upload.zipName,
        phase: "running",
        files: upload.files.map((f, i) => ({
          id: crypto.randomUUID(),
          name: f.name,
          type: f.type,
          size: f.blob.size,
          blob: f.blob,
          storagePath: `${folder}/${i + 1}-${safeName(f.name)}`,
          status: "queued",
          progress: 0,
          uploaded: false,
          text: "",
        })),
      };
    });
    commit([...jobsRef.current, ...jobs]);
    const fileCount = jobs.reduce((n, j) => n + j.files.length, 0);
    setAnnouncement(
      jobs.length === 1
        ? `Started uploading ${fileCount} ${fileCount === 1 ? "file" : "files"} for ${jobs[0].details.title}`
        : `Started uploading ${fileCount} files as ${jobs.length} materials`,
    );
    pump();
  }

  function cancelFile(jobId: string, fileId: string) {
    const file = getFile(jobId, fileId);
    if (!file) return;
    if (file.status === "uploading" || file.status === "extracting") {
      controllers.current.get(fileId)?.abort(new DOMException("Cancelled", "AbortError"));
      return;
    }
    if (file.status === "queued" || file.status === "failed") {
      if (file.uploaded) removeStored([file.storagePath]);
      patchFile(jobId, fileId, { status: "cancelled", progress: null, uploaded: false });
      setAnnouncement(`${file.name}: ${file.status === "failed" ? "removed" : "cancelled"}`);
      settle(jobId);
    }
  }

  function retryFile(jobId: string, fileId: string) {
    const file = getFile(jobId, fileId);
    if (!file || file.status !== "failed") return;
    patchFile(jobId, fileId, { status: "queued", error: undefined, progress: 0 });
    patchJob(jobId, { phase: "running" });
    pump();
  }

  function retryPublish(jobId: string) {
    if (getJob(jobId)?.phase === "failed") void publish(jobId);
  }

  function retryAllFailed() {
    for (const job of jobsRef.current) {
      if (job.phase === "failed") {
        void publish(job.id);
        continue;
      }
      const failed = job.files.filter((f) => f.status === "failed");
      if (!failed.length) continue;
      commit(
        jobsRef.current.map((j) =>
          j.id === job.id
            ? { ...j, phase: "running", files: j.files.map((f) => (f.status === "failed" ? { ...f, status: "queued", error: undefined, progress: 0 } : f)) }
            : j,
        ),
      );
    }
    pump();
  }

  function publishWithoutFailed(jobId: string) {
    const job = getJob(jobId);
    if (!job || job.phase !== "waiting") return;
    for (const f of job.files) if (f.status === "failed") cancelFile(jobId, f.id);
  }

  function dismissFinished() {
    commit(jobsRef.current.filter((j) => !isFinishedJob(j)));
  }

  // Converting runs on the server, so leaving the page doesn't stop it: no warning for that.
  const busy = jobs.some((j) => !isFinishedJob(j) && j.phase !== "converting");

  // Leaving the page would stop uploads that are still running.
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
  const value = useMemo<UploadManagerValue>(() => ({ jobs, announcement, busy, start, cancelFile, retryFile, retryPublish, retryAllFailed, publishWithoutFailed, dismissFinished, retryPreview }), [jobs, announcement, busy, userId]);

  return (
    <UploadManagerContext.Provider value={value}>
      {children}
      <UploadPanel />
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
