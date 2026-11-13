"use client";

import Link from "next/link";
import { useState } from "react";
import { formatBytes } from "@/lib/file-types";
import { isActiveFile, isFinishedJob, useUploadManager, type UploadFileItem, type UploadJob } from "./UploadManager";

/** Bottom-right upload progress, like a cloud drive's. Stays visible across pages. */
export default function UploadPanel() {
  const { jobs, announcement, busy, cancelFile, retryFile, retryPublish, retryAllFailed, publishWithoutFailed, dismissFinished, retryPreview } = useUploadManager();
  const [minimised, setMinimised] = useState(false);

  const files = jobs.flatMap((j) => j.files);
  const active = files.filter(isActiveFile).length;
  const attention = jobs.filter((j) => j.phase === "waiting" || j.phase === "failed").length;
  const saving = jobs.some((j) => j.phase === "saving");
  const previewing = files.filter((f) => f.status === "converting").length;

  const title = active
    ? `Uploading ${active} ${active === 1 ? "file" : "files"}`
    : saving
      ? "Publishing…"
      : attention
        ? `${attention} ${attention === 1 ? "upload needs" : "uploads need"} attention`
        : previewing
          ? `Converting ${previewing === 1 ? "1 file" : `${previewing} files`}…`
          : `${jobs.filter((j) => j.phase === "done").length === 1 ? "Upload" : "Uploads"} complete`;

  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {jobs.length > 0 && (
        <section
          aria-label="Uploads"
          className="fixed inset-x-0 bottom-0 z-40 flex max-h-[70dvh] flex-col overflow-hidden rounded-t-2xl border border-border bg-card shadow-2xl sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[25rem] sm:rounded-2xl"
        >
          <header className="flex items-center gap-2 border-b border-border bg-primary px-4 py-3 text-on-primary">
            {(active > 0 || saving || previewing > 0) && (
              <span aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent" />
            )}
            <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h2>
            <button
              type="button"
              onClick={() => setMinimised((m) => !m)}
              aria-expanded={!minimised}
              aria-label={minimised ? "Expand uploads" : "Minimise uploads"}
              className="grid h-8 w-8 place-items-center rounded-full hover:bg-on-primary/15"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className={`h-4 w-4 transition-transform ${minimised ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
            <button
              type="button"
              onClick={dismissFinished}
              disabled={busy}
              aria-label="Close uploads"
              title={busy ? "Available when nothing is uploading" : "Close"}
              className="grid h-8 w-8 place-items-center rounded-full hover:bg-on-primary/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </header>

          <BatchSummary jobs={jobs} onRetryAll={retryAllFailed} />

          {!minimised && (
            <div className="overflow-y-auto">
              {jobs.map((job) => (
                <JobGroup
                  key={job.id}
                  job={job}
                  onCancel={cancelFile}
                  onRetry={retryFile}
                  onRetryPublish={retryPublish}
                  onPublishWithoutFailed={publishWithoutFailed}
                  onRetryPreview={retryPreview}
                />
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}

/** "3 of 8 done" while running; afterwards what happened, where to find it, and Retry failed. */
function BatchSummary({ jobs, onRetryAll }: { jobs: UploadJob[]; onRetryAll: () => void }) {
  const files = jobs.flatMap((j) => j.files).filter((f) => f.status !== "cancelled");
  const done = files.filter((f) => f.status === "done").length;
  const failedFiles = files.filter((f) => f.status === "failed").length;
  const failedJobs = jobs.filter((j) => j.phase === "failed").length;
  const running = files.some(isActiveFile) || jobs.some((j) => j.phase === "saving" || j.phase === "converting");
  const published = jobs.filter((j) => j.phase === "done");
  if (!files.length) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-2 text-xs">
      <p className="min-w-0 flex-1">
        <span className="font-semibold tabular-nums">
          {done} of {files.length} done
        </span>
        {failedFiles + failedJobs > 0 && (
          <span className="text-danger">
            {" "}
            · {failedFiles + failedJobs} failed
          </span>
        )}
        {!running && published.length > 0 && (
          <span className="text-muted">
            {" "}
            · {published.length} {published.length === 1 ? "material" : "materials"} published
          </span>
        )}
      </p>
      {!running && failedFiles + failedJobs > 0 && (
        <button type="button" onClick={onRetryAll} className="rounded-full px-2.5 py-1 font-semibold hover:bg-subtle">
          Retry failed
        </button>
      )}
      {!running && published.length === 1 && (
        <Link href={`/materials/${published[0].materialId}?tool=summary`} className="font-semibold underline underline-offset-2">
          Open material
        </Link>
      )}
      {!running && published.length > 1 && (
        <Link href="/my-uploads" className="font-semibold underline underline-offset-2">
          View in My uploads
        </Link>
      )}
    </div>
  );
}

function JobGroup({
  job,
  onCancel,
  onRetry,
  onRetryPublish,
  onPublishWithoutFailed,
  onRetryPreview,
}: {
  job: UploadJob;
  onCancel: (jobId: string, fileId: string) => void;
  onRetry: (jobId: string, fileId: string) => void;
  onRetryPublish: (jobId: string) => void;
  onPublishWithoutFailed: (jobId: string) => void;
  onRetryPreview: (jobId: string, fileId: string) => void;
}) {
  const visible = job.files.filter((f) => f.status !== "cancelled" || job.files.length === 1);
  const doneFiles = job.files.filter((f) => f.status === "done");
  return (
    <div className="border-b border-border last:border-b-0">
      <div className="flex items-baseline justify-between gap-3 bg-subtle px-4 py-2 text-xs">
        <p className="min-w-0 truncate font-semibold" title={job.details.title}>
          {job.details.title}
          {job.zipName && <span className="font-normal text-muted"> · from {job.zipName}</span>}
        </p>
        <JobStatus job={job} onRetryPublish={onRetryPublish} />
      </div>
      <ul>
        {visible.map((file) => (
          <FileRow
            key={file.id}
            file={file}
            viewHref={job.phase === "done" && job.materialId && file.status === "done" ? `/materials/${job.materialId}?file=${doneFiles.indexOf(file)}` : undefined}
            onCancel={() => onCancel(job.id, file.id)}
            onRetry={() => onRetry(job.id, file.id)}
            onRetryPreview={() => onRetryPreview(job.id, file.id)}
          />
        ))}
      </ul>
      {job.phase === "waiting" && (
        <div className="flex flex-wrap items-center gap-2 px-4 pb-3 text-xs text-muted">
          <p className="min-w-0 flex-1">Retry the failed file, or publish the material without it.</p>
          {job.files.some((f) => f.status === "done") && (
            <button type="button" onClick={() => onPublishWithoutFailed(job.id)} className="rounded-full border border-border px-2.5 py-1 font-semibold text-foreground hover:bg-subtle">
              Publish without failed files
            </button>
          )}
        </div>
      )}
      {job.phase === "failed" && job.error && (
        <p role="alert" className="px-4 pb-3 text-xs text-danger">
          {job.error}
        </p>
      )}
    </div>
  );
}

function JobStatus({ job, onRetryPublish }: { job: UploadJob; onRetryPublish: (jobId: string) => void }) {
  switch (job.phase) {
    case "saving":
      return <span className="shrink-0 text-muted">Publishing…</span>;
    case "converting":
      return <span className="shrink-0 text-muted">Preparing slides…</span>;
    case "done":
      return (
        <Link href={`/materials/${job.materialId}?tool=summary`} className="shrink-0 font-semibold underline underline-offset-2">
          Open material
        </Link>
      );
    case "failed":
      return (
        <button type="button" onClick={() => onRetryPublish(job.id)} className="shrink-0 font-semibold underline underline-offset-2">
          Retry publish
        </button>
      );
    case "cancelled":
      return <span className="shrink-0 text-muted">Cancelled</span>;
    case "waiting":
      return <span className="shrink-0 text-danger">Needs attention</span>;
    default:
      return isFinishedJob(job) ? null : <span className="shrink-0 text-muted">In progress</span>;
  }
}

const STATUS_LABEL: Record<UploadFileItem["status"], string> = {
  queued: "Queued",
  uploading: "Uploading",
  extracting: "Extracting text",
  converting: "Converting",
  done: "Done",
  failed: "Failed",
  cancelled: "Cancelled",
};

function FileRow({
  file,
  viewHref,
  onCancel,
  onRetry,
  onRetryPreview,
}: {
  file: UploadFileItem;
  viewHref?: string;
  onCancel: () => void;
  onRetry: () => void;
  onRetryPreview: () => void;
}) {
  const running = file.status === "uploading" || file.status === "extracting";
  const converting = file.status === "converting";
  const pct = file.progress === null ? null : Math.round(file.progress * 100);
  const label =
    file.status === "uploading"
      ? `Uploading${pct !== null ? ` ${pct}%` : ""}`
      : file.status === "extracting"
        ? `${file.step ?? "Extracting text"}${pct !== null && pct > 0 ? ` ${pct}%` : ""}`
        : converting
          ? `${file.step ?? "Converting"}… (up to a minute)`
        : STATUS_LABEL[file.status];

  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-3">
        <FileBadge status={file.status} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={file.name}>
            {file.name}
          </p>
          <p className={`text-xs ${file.status === "failed" ? "text-danger" : "text-muted"}`}>
            {label} · {formatBytes(file.size)}
          </p>
        </div>
        {(running || file.status === "queued") && (
          <button type="button" onClick={onCancel} className="rounded-full px-2.5 py-1 text-xs font-semibold hover:bg-subtle" aria-label={`Cancel ${file.name}`}>
            Cancel
          </button>
        )}
        {file.status === "failed" && (
          <>
            <button type="button" onClick={onRetry} className="rounded-full px-2.5 py-1 text-xs font-semibold hover:bg-subtle" aria-label={`Retry ${file.name}`}>
              Retry
            </button>
            <button type="button" onClick={onCancel} className="rounded-full px-2.5 py-1 text-xs text-muted hover:bg-subtle" aria-label={`Remove ${file.name}`}>
              Remove
            </button>
          </>
        )}
        {viewHref && (
          <Link href={viewHref} className="rounded-full px-2.5 py-1 text-xs font-semibold hover:bg-subtle" aria-label={`View ${file.name}`}>
            View
          </Link>
        )}
      </div>
      {(running || converting || file.status === "queued") && (
        <div
          role="progressbar"
          aria-label={`${file.name}: ${label}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct ?? undefined}
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-subtle"
        >
          {pct === null ? (
            <div className="progress-indeterminate h-full w-1/3 rounded-full bg-foreground" />
          ) : (
            <div className="h-full rounded-full bg-foreground transition-[width] duration-200" style={{ width: `${file.status === "queued" ? 0 : pct}%` }} />
          )}
        </div>
      )}
      {file.status === "failed" && file.error && <p className="mt-1.5 text-xs leading-relaxed">{file.error}</p>}
      {file.status === "done" && file.note && <p className="mt-1.5 text-xs leading-relaxed text-muted">{file.note}</p>}
      {file.status === "done" && file.preview && <PreviewLine file={file} onRetry={onRetryPreview} />}
    </li>
  );
}

function FileBadge({ status }: { status: UploadFileItem["status"] }) {
  const base = "grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold";
  if (status === "done")
    return (
      <span aria-hidden="true" className={`${base} bg-primary text-on-primary`}>
        ✓
      </span>
    );
  if (status === "failed")
    return (
      <span aria-hidden="true" className={`${base} bg-danger-soft text-danger`}>
        !
      </span>
    );
  if (status === "cancelled")
    return (
      <span aria-hidden="true" className={`${base} bg-subtle text-muted`}>
        –
      </span>
    );
  return (
    <span aria-hidden="true" className={`${base} border border-border`}>
      {status === "queued" ? "" : <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-foreground border-t-transparent" />}
    </span>
  );
}

/** Under a published PowerPoint or Word file: its PDF preview being prepared on the server. */
function PreviewLine({ file, onRetry }: { file: UploadFileItem; onRetry: () => void }) {
  const preview = file.preview!;
  switch (preview.status) {
    case "pending":
      return (
        <p className="mt-1.5 flex items-center gap-2 text-xs text-muted">
          <span aria-hidden="true" className="h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent" />
          Preparing preview…
        </p>
      );
    case "ready":
      return <p className="mt-1.5 text-xs text-success">Preview ready: slides show as in the original.</p>;
    case "failed":
      return (
        <div className="mt-1.5 flex items-start gap-2 text-xs">
          <p className="min-w-0 flex-1 leading-relaxed text-danger">Preview failed. {preview.error} The text view still works.</p>
          <button type="button" onClick={onRetry} className="shrink-0 rounded-full px-2.5 py-1 font-semibold hover:bg-subtle" aria-label={`Retry the preview of ${file.name}`}>
            Retry
          </button>
        </div>
      );
    default:
      return preview.error ? <p className="mt-1.5 text-xs leading-relaxed text-muted">{preview.error}</p> : null;
  }
}
