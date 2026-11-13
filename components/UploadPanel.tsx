"use client";

import { useEffect, useState } from "react";
import { needsAttention, useUploadManager, type UploadFileItem, type UploadJob } from "./UploadManager";

/** How long "Uploaded" stays before the panel goes away. */
const DONE_SHOW_MS = 1000;
/** The fade/slide out at the end. */
const LEAVE_MS = 250;

type RowState = "waiting" | "uploading" | "uploaded" | "failed";

interface Row {
  job: UploadJob;
  file: UploadFileItem;
  state: RowState;
}

/**
 * Bottom-right upload progress: a title and one row per file. Files upload
 * one at a time (spinner), then show a check; text extraction, saving and
 * previews continue silently in the background. When every file is uploaded
 * the panel shows "Uploaded" for a second and goes away. A failure keeps it
 * open with Retry and Dismiss for that file, and brings it back if it happens
 * after the panel has gone (for example while saving).
 */
export default function UploadPanel() {
  const { jobs, retry, dismiss, panelFinished } = useUploadManager();

  const rows: Row[] = jobs.flatMap((job) =>
    job.files
      .filter((file) => file.status !== "cancelled")
      // Once the panel has gone for a material, only problems bring it back.
      .filter((file) => !job.panelDone || needsAttention(job, file))
      .map((file) => ({
        job,
        file,
        state: needsAttention(job, file)
          ? "failed"
          : file.status === "queued"
            ? "waiting"
            : file.status === "uploading"
              ? "uploading"
              : "uploaded",
      })),
  );
  const uploading = rows.some((r) => r.state === "uploading" || r.state === "waiting");
  const failed = rows.filter((r) => r.state === "failed").length;
  const complete = rows.length > 0 && !uploading && !failed;
  const signature = rows.map((r) => r.file.id).join();

  // Finished: show "Uploaded" for a moment, fade out, then hand over (the material opens).
  const [leavingFor, setLeavingFor] = useState<string | null>(null);
  const leaving = complete && leavingFor === signature;
  useEffect(() => {
    if (!complete) return;
    const ids = [...new Set(rows.map((r) => r.job.id))];
    const fade = setTimeout(() => setLeavingFor(signature), DONE_SHOW_MS);
    const finish = setTimeout(() => panelFinished(ids), DONE_SHOW_MS + LEAVE_MS);
    return () => {
      clearTimeout(fade);
      clearTimeout(finish);
    };
    // `signature` identifies the rows; panelFinished is stable for this purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complete, signature]);

  const title = uploading
    ? "Uploading"
    : failed
      ? `Couldn't upload ${failed === 1 ? "1 file" : `${failed} files`}`
      : "Uploaded";

  return (
    <>
      {/* Screen readers hear "Uploading", then "Uploaded" (or the failure). */}
      <p role="status" aria-live="polite" className="sr-only">
        {rows.length ? title : ""}
      </p>
      {rows.length > 0 && (
        <section
          aria-label="Uploads"
          className={`panel-in fixed inset-x-0 bottom-0 z-40 flex max-h-[60dvh] flex-col overflow-hidden rounded-t-2xl border border-border bg-card shadow-2xl transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-opacity sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-80 sm:rounded-2xl ${
            leaving ? "translate-y-4 opacity-0 motion-reduce:translate-y-0" : ""
          }`}
        >
          <header className="flex items-center gap-2 px-4 pb-2 pt-3">
            <h2 aria-hidden="true" className="flex-1 text-sm font-semibold">
              {title}
            </h2>
            {complete && <Check />}
          </header>
          <ul className="overflow-y-auto px-2 pb-2">
            {rows.map((row) => (
              <li key={row.file.id} className="flex items-center gap-3 rounded-xl px-2 py-2">
                <RowMark state={row.state} />
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-sm ${row.state === "waiting" ? "text-muted" : ""}`} title={row.file.name}>
                    {row.file.name.split("/").pop()}
                  </p>
                  {row.state === "failed" && (
                    <p className="truncate text-xs text-danger">{row.job.phase === "failed" ? row.job.error ?? "Couldn't save." : row.file.error ?? "Upload failed."}</p>
                  )}
                </div>
                {row.state === "failed" && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => retry(row.job.id, row.file.id)}
                      aria-label={`Retry ${row.file.name}`}
                      className="rounded-full px-2.5 py-1 text-xs font-semibold hover:bg-subtle"
                    >
                      Retry
                    </button>
                    <button
                      type="button"
                      onClick={() => dismiss(row.job.id, row.file.id)}
                      aria-label={`Dismiss ${row.file.name}`}
                      className="rounded-full px-2.5 py-1 text-xs text-muted hover:bg-subtle hover:text-foreground"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function RowMark({ state }: { state: RowState }) {
  const box = "grid h-5 w-5 shrink-0 place-items-center";
  switch (state) {
    case "uploading":
      return (
        <span className={box} aria-label="Uploading" role="img">
          {/* A light spinner; with reduced motion, a softly pulsing dot. */}
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-foreground/20 border-t-foreground motion-reduce:hidden" />
          <span className="hidden h-2 w-2 animate-pulse rounded-full bg-foreground motion-reduce:block" />
        </span>
      );
    case "waiting":
      return (
        <span className={box} aria-label="Waiting" role="img">
          <span className="h-4 w-4 rounded-full border-2 border-border" />
        </span>
      );
    case "failed":
      return (
        <span className={`${box} rounded-full bg-danger-soft text-[0.7rem] font-bold text-danger ring-1 ring-danger-border`} aria-label="Failed" role="img">
          !
        </span>
      );
    default:
      return <Check label="Uploaded" />;
  }
}

function Check({ label }: { label?: string }) {
  return (
    <span
      className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary text-on-primary"
      aria-label={label}
      aria-hidden={label ? undefined : true}
      role={label ? "img" : undefined}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="m5 12.5 4.5 4.5L19 7.5" />
      </svg>
    </span>
  );
}
