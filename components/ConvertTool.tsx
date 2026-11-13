"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import {
  ACCEPT_ATTRIBUTE,
  CONVERSIONS,
  detectFormat,
  FORMAT_INFO,
  formatBytes,
  MAX_CONVERT_BYTES,
  outputFileName,
  SUPPORTED_LIST,
  type ConvertFormat,
  type ConvertWhere,
} from "@/lib/convert-formats";
import { useAuth } from "./AuthProvider";
import { Alert } from "./auth/AuthUI";

interface ServerInfo {
  serverEnabled: boolean;
  signedIn: boolean;
  remaining: number | null;
  limit: number;
}

interface Result {
  url: string;
  name: string;
  size: number;
  warning?: string;
}

type Phase =
  | { kind: "idle" }
  | { kind: "working"; label: string; percent?: number }
  | { kind: "done"; result: Result }
  | { kind: "error"; message: string };

export default function ConvertTool() {
  const { auth } = useAuth();
  const inputId = useId();
  const resultRef = useRef<HTMLDivElement>(null);
  const [server, setServer] = useState<ServerInfo | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [from, setFrom] = useState<ConvertFormat | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [target, setTarget] = useState<ConvertFormat | "">("");
  const [dragging, setDragging] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });

  // Ask the server whether server conversions are available and how many are left.
  useEffect(() => {
    if (auth.status === "loading") return;
    let cancelled = false;
    fetch("/api/convert", { cache: "no-store" })
      .then((r) => r.json())
      .then((info: ServerInfo) => !cancelled && setServer(info))
      .catch(() => !cancelled && setServer({ serverEnabled: false, signedIn: false, remaining: null, limit: 10 }));
    return () => {
      cancelled = true;
    };
  }, [auth.status]);

  // Free the result's memory when it's replaced or the page unmounts.
  const resultUrl = phase.kind === "done" ? phase.result.url : null;
  useEffect(() => {
    return () => {
      if (resultUrl) URL.revokeObjectURL(resultUrl);
    };
  }, [resultUrl]);

  function serverBlocker(): string | null {
    if (!server) return "checking…";
    if (!server.serverEnabled) return "not set up yet";
    if (!server.signedIn) return "log in to use";
    if (server.remaining === 0) return "daily limit reached";
    return null;
  }

  const options = from
    ? CONVERSIONS[from].map((c) => ({ ...c, blocker: c.where === "server" ? serverBlocker() : null }))
    : [];

  function chooseFile(next: File | null) {
    setPhase({ kind: "idle" });
    setFile(null);
    setFrom(null);
    setTarget("");
    setFileError(null);
    if (!next) return;

    const format = detectFormat(next.name);
    if (!format) {
      setFileError(`We can't convert "${next.name}". Supported file types: ${SUPPORTED_LIST}.`);
      return;
    }
    if (next.size > MAX_CONVERT_BYTES) {
      setFileError(`"${next.name}" is ${formatBytes(next.size)}. The limit is ${formatBytes(MAX_CONVERT_BYTES)}.`);
      return;
    }
    if (next.size === 0) {
      setFileError(`"${next.name}" is empty.`);
      return;
    }
    setFile(next);
    setFrom(format);
    // Preselect the first target that can run right now.
    const usable = CONVERSIONS[format].find((c) => c.where === "browser" || !serverBlocker());
    setTarget(usable?.to ?? "");
  }

  const selected = options.find((o) => o.to === target);
  const canConvert = Boolean(file && from && selected && !selected.blocker && phase.kind !== "working");

  async function convert() {
    if (!file || !from || !selected || selected.blocker) return;
    const name = outputFileName(file.name, selected.to);
    try {
      let blob: Blob;
      let warning: string | undefined;
      if (selected.where === "browser") {
        setPhase({ kind: "working", label: "Converting in your browser…" });
        const { convertInBrowser } = await import("@/lib/convert-browser");
        ({ blob, warning } = await convertInBrowser(file, from, selected.to));
      } else {
        setPhase({ kind: "working", label: "Uploading…", percent: 0 });
        const res = await uploadForServerConversion(file, selected.to, (p) =>
          setPhase(
            p < 1
              ? { kind: "working", label: `Uploading… ${Math.round(p * 100)}%`, percent: p * 100 }
              : { kind: "working", label: "Converting on the server… this can take up to a minute." },
          ),
        );
        blob = res.blob;
        if (res.remaining !== null) setServer((s) => (s ? { ...s, remaining: res.remaining } : s));
      }
      setPhase({ kind: "done", result: { url: URL.createObjectURL(blob), name, size: blob.size, warning } });
      requestAnimationFrame(() => resultRef.current?.focus());
    } catch (err) {
      setPhase({ kind: "error", message: err instanceof Error ? err.message : "The conversion failed." });
    }
  }

  return (
    <div className="space-y-6">
      <ServerNotice server={server} />

      <div className="panel space-y-6 p-5 sm:p-8">
        {/* Drop zone: a <label> for the visually hidden file input, so click, keyboard and drop all work. */}
        <div>
          <input
            id={inputId}
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            className="peer sr-only"
            disabled={phase.kind === "working"}
            onChange={(e) => {
              chooseFile(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
            aria-describedby={`${inputId}-hint`}
          />
          <label
            htmlFor={inputId}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (phase.kind !== "working") chooseFile(e.dataTransfer.files?.[0] ?? null);
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-6 py-12 text-center transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-foreground ${
              dragging ? "border-foreground bg-subtle" : "border-field-border hover:bg-subtle"
            }`}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-8 w-8 text-muted" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 15V4m0 0-4 4m4-4 4 4M4.5 15v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3" />
            </svg>
            {file ? (
              <>
                <span className="mt-3 max-w-full truncate font-semibold">{file.name}</span>
                <span className="mt-1 text-sm text-muted">
                  {from && FORMAT_INFO[from].label} · {formatBytes(file.size)} · Click or drop to choose another file
                </span>
              </>
            ) : (
              <>
                <span className="mt-3 font-semibold">Drop a file here, or click to choose</span>
                <span id={`${inputId}-hint`} className="mt-1 text-sm text-muted">
                  {SUPPORTED_LIST} · up to {formatBytes(MAX_CONVERT_BYTES)}
                </span>
              </>
            )}
          </label>
          {fileError && (
            <div className="mt-3">
              <Alert tone="error">{fileError}</Alert>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="convert-target" className="mb-1.5 block text-sm font-semibold">
              Convert to
            </label>
            <select
              id="convert-target"
              value={target}
              disabled={!from || phase.kind === "working"}
              onChange={(e) => {
                setTarget(e.target.value as ConvertFormat);
                setPhase({ kind: "idle" });
              }}
              className="field rounded-full px-4 disabled:opacity-60"
              aria-describedby="convert-target-hint"
            >
              {!from && <option value="">Choose a file first</option>}
              {from && !target && <option value="">Choose a format</option>}
              {options.map((o) => (
                <option key={o.to} value={o.to} disabled={Boolean(o.blocker)}>
                  {FORMAT_INFO[o.to].label}
                  {o.blocker ? ` (${o.blocker})` : o.where === "browser" ? " · in your browser" : " · on our server"}
                </option>
              ))}
            </select>
          </div>
          <button type="button" onClick={convert} disabled={!canConvert} className="btn-primary px-8 py-2.5">
            {phase.kind === "working" ? "Converting…" : "Convert"}
          </button>
        </div>
        <p id="convert-target-hint" className="-mt-2 text-xs text-muted">
          {selected ? whereNote(selected.where) : "Only the formats that make sense for your file are shown."}
        </p>

        {phase.kind === "working" && <Progress label={phase.label} percent={phase.percent} />}

        {phase.kind === "error" && <Alert tone="error">{phase.message}</Alert>}

        {phase.kind === "done" && (
          <div
            ref={resultRef}
            tabIndex={-1}
            role="status"
            className="flex flex-col gap-4 rounded-2xl bg-subtle p-5 sm:flex-row sm:items-center"
          >
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Your file is ready</p>
              <p className="truncate text-sm text-muted">
                {phase.result.name} · {formatBytes(phase.result.size)}
              </p>
              {phase.result.warning && <p className="mt-2 text-sm">{phase.result.warning}</p>}
            </div>
            <a href={phase.result.url} download={phase.result.name} className="btn-primary">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 4v11m0 0-4-4m4 4 4-4M4.5 15v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3" />
              </svg>
              Download
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

function whereNote(where: ConvertWhere) {
  return where === "browser"
    ? "Runs in your browser. Your file never leaves your device."
    : "Runs on our server through CloudConvert. Files are deleted as soon as the conversion is done.";
}

function ServerNotice({ server }: { server: ServerInfo | null }) {
  if (!server) return null;
  if (!server.serverEnabled) {
    return (
      <Alert tone="info">
        Server conversions (PowerPoint, Word, Excel, and PDF to Word) aren&apos;t set up yet. Conversions that
        run in your browser still work: TXT to PDF, images to PDF, PDF to TXT and Word to TXT.
      </Alert>
    );
  }
  if (!server.signedIn) {
    return (
      <Alert tone="info">
        <Link href="/login?next=/convert" className="link">
          Log in
        </Link>{" "}
        to use server conversions ({server.limit} per day). Browser conversions work without an account.
      </Alert>
    );
  }
  if (server.remaining === null) {
    return (
      <Alert tone="info">
        Couldn&apos;t read your daily limit. If server conversions fail, run
        supabase/migrations/add_conversion_quota.sql.
      </Alert>
    );
  }
  return (
    <p className="text-sm text-muted">
      {server.remaining} of {server.limit} server conversions left today.
    </p>
  );
}

function Progress({ label, percent }: { label: string; percent?: number }) {
  return (
    <div role="status" aria-live="polite" className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-subtle"
        role="progressbar"
        aria-label="Conversion progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent !== undefined ? Math.round(percent) : undefined}
      >
        {percent !== undefined ? (
          <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
        ) : (
          <div className="progress-indeterminate h-full w-1/3 rounded-full bg-primary" />
        )}
      </div>
    </div>
  );
}

/** POST to /api/convert with upload progress (fetch can't report upload progress). */
function uploadForServerConversion(
  file: File,
  to: ConvertFormat,
  onProgress: (fraction: number) => void,
): Promise<{ blob: Blob; remaining: number | null }> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("to", to);
    form.append("file", file);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/convert");
    xhr.responseType = "blob";
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.min(e.loaded / e.total, 0.99));
    xhr.upload.onload = () => onProgress(1);
    xhr.onerror = () => reject(new Error("Network error. Check your connection and try again."));
    xhr.ontimeout = () => reject(new Error("The conversion took too long. Try a smaller file."));
    xhr.onload = async () => {
      if (xhr.status === 200) {
        const remaining = xhr.getResponseHeader("X-Conversions-Remaining");
        resolve({ blob: xhr.response as Blob, remaining: remaining === null ? null : Number(remaining) });
        return;
      }
      let message = `The conversion failed (error ${xhr.status}).`;
      try {
        const body = JSON.parse(await (xhr.response as Blob).text()) as { error?: string };
        if (body.error) message = body.error;
      } catch {
        // keep the generic message
      }
      reject(new Error(message));
    };
    xhr.send(form);
  });
}
