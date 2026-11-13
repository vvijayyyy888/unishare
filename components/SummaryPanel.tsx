"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useState, useSyncExternalStore } from "react";
import { AiError, generateSummary, type StudySummary } from "@/lib/ai";
import { studySummaryToMarkdown } from "@/lib/study-summary-text";
import StudySummaryView, { SUMMARY_PARTS } from "./StudySummaryView";

interface Props {
  materialId: string;
  fileName: string;
}

type Failure = { message: string; login: boolean };

const failureFrom = (err: unknown): Failure => ({
  message: err instanceof AiError ? err.message : "We couldn't write the summary just now. Please try again.",
  login: err instanceof AiError && err.code === "unauthenticated",
});

/**
 * One summary request and what it has reported so far. Kept outside the
 * component so switching tools (or React's dev double-run) doesn't start a
 * second request, and a summary keeps arriving while another tool is open.
 */
interface Load {
  progress: string | null;
  partial: Partial<StudySummary> | null;
  summary: StudySummary | null;
  failure: Failure | null;
  running: boolean;
  fresh: boolean;
  /** Bumped on every change, for useSyncExternalStore. */
  version: number;
  listeners: Set<() => void>;
}

const loads = new Map<string, Load>();

function startLoad(materialId: string, fresh: boolean): Load {
  const previous = loads.get(materialId);
  if (previous?.running) return previous;
  const load: Load = {
    progress: null,
    partial: null,
    summary: previous?.summary ?? null,
    failure: null,
    running: true,
    fresh,
    version: (previous?.version ?? 0) + 1,
    listeners: previous?.listeners ?? new Set(),
  };
  loads.set(materialId, load);
  const notify = () => {
    load.version++;
    load.listeners.forEach((l) => l());
  };
  generateSummary(materialId, {
    fresh,
    onEvent: (event) => {
      if (event.type === "progress") load.progress = event.message;
      if (event.type === "partial") load.partial = event.summary;
      notify();
    },
  })
    .then((summary) => {
      load.summary = summary;
      load.partial = null;
    })
    .catch((err) => {
      load.failure = failureFrom(err);
    })
    .finally(() => {
      load.running = false;
      load.progress = null;
      notify();
    });
  notify();
  return load;
}

/** The current load for a material (starting it on first use), re-rendering on every update. */
function useLoad(materialId: string): Load | undefined {
  const subscribe = useCallback(
    (listener: () => void) => {
      const load = loads.get(materialId) ?? startLoad(materialId, false);
      load.listeners.add(listener);
      return () => {
        load.listeners.delete(listener);
      };
    },
    [materialId],
  );
  useSyncExternalStore(subscribe, () => loads.get(materialId)?.version ?? -1, () => -1);
  return loads.get(materialId);
}

export default function SummaryPanel({ materialId, fileName }: Props) {
  const load = useLoad(materialId);
  const [notice, setNotice] = useState<string | null>(null);
  const pathname = usePathname();

  const summary = load?.summary ?? null;
  const busy = !load || load.running;
  const failure = load?.failure ?? null;

  function regenerate(fresh: boolean) {
    setNotice(null);
    startLoad(materialId, fresh);
  }

  async function copy() {
    if (!summary) return;
    try {
      await navigator.clipboard.writeText(studySummaryToMarkdown(summary, fileName));
      setNotice("Summary copied to the clipboard.");
    } catch {
      setNotice("Couldn't copy. Use Download instead.");
    }
  }

  function download() {
    if (!summary) return;
    const blob = new Blob([studySummaryToMarkdown(summary, fileName)], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileName.replace(/\.[^.]+$/, "") || "document"} - study summary.md`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice("Summary downloaded.");
  }

  const live = busy ? load?.partial : null;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-border bg-background p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-on-primary">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
              <path d="M14 3v5h5M9 13h6M9 17h4" />
            </svg>
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">AI study summary</p>
            <p className="truncate font-semibold" title={fileName}>
              {fileName}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={copy} disabled={!summary || busy} className="btn-secondary px-4 py-2">
            <Icon d="M8 8h12v12H8zM16 8V4H4v12h4" />
            Copy
          </button>
          <button type="button" onClick={download} disabled={!summary || busy} className="btn-secondary px-4 py-2">
            <Icon d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" />
            Download
          </button>
          <button type="button" onClick={() => regenerate(true)} disabled={busy} aria-busy={busy} className="btn-primary px-4 py-2">
            {busy ? (
              <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : (
              <Icon d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
            )}
            {busy ? "Writing…" : "Regenerate"}
          </button>
        </div>
      </header>

      <p role="status" className="sr-only">
        {notice ?? ""}
      </p>
      {notice && !busy && <p className="-mt-3 text-sm text-muted">{notice}</p>}

      {failure && !busy && (
        <div role="alert" className="rounded-2xl border-l-4 border-danger-border bg-danger-soft px-4 py-3 text-sm">
          <p>{failure.message}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {failure.login ? (
              <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="btn-primary px-4 py-1.5">
                Log in
              </Link>
            ) : (
              <button type="button" onClick={() => regenerate(!!summary)} className="btn-secondary px-4 py-1.5">
                Try again
              </button>
            )}
          </div>
        </div>
      )}

      {busy && <Progress message={load?.progress ?? null} regenerating={!!summary && !!load?.fresh} />}

      {live ? (
        <LiveSummary partial={live} />
      ) : (
        busy && !summary && <SummarySkeleton />
      )}

      {summary && !live && (
        <article aria-busy={busy} className={busy ? "pointer-events-none opacity-40 transition-opacity" : "transition-opacity"}>
          <h4 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{summary.title}</h4>
          <nav aria-label="Summary sections" className="mt-4 flex flex-wrap gap-1.5">
            {SUMMARY_PARTS.map((part) => (
              <a
                key={part.id}
                href={`#summary-${part.id}`}
                className="rounded-full border border-border px-3 py-1 text-xs font-medium text-muted hover:bg-subtle hover:text-foreground"
              >
                {part.label}
              </a>
            ))}
          </nav>
          <div className="mt-6">
            <StudySummaryView summary={summary} />
          </div>
        </article>
      )}
    </div>
  );
}

/** What the server says it is doing ("Reading section 2 of 5…", "The AI is busy…"). */
function Progress({ message, regenerating }: { message: string | null; regenerating: boolean }) {
  const waiting = message?.startsWith("The AI is busy");
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-sm ${waiting ? "border-danger-border bg-danger-soft" : "border-border"}`}
    >
      <span aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-foreground/20 border-t-foreground" />
      <span className="font-medium">{message ?? (regenerating ? "Starting a fresh summary…" : "Opening the summary…")}</span>
    </div>
  );
}

/** The summary as it is being written: whatever parts have arrived so far. */
function LiveSummary({ partial }: { partial: Partial<StudySummary> }) {
  const sections = (partial.sections ?? []).filter((s) => s && (s.heading || s.explanation));
  return (
    <article aria-busy="true" aria-label="Summary being written" className="space-y-6">
      {partial.title && <h4 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{partial.title}</h4>}
      {(partial.overview?.topic || partial.overview?.purpose) && (
        <div className="grid gap-4 md:grid-cols-2">
          {partial.overview?.topic && (
            <div className="rounded-2xl bg-subtle p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">What it&apos;s about</p>
              <p className="mt-2 leading-relaxed">{partial.overview.topic}</p>
            </div>
          )}
          {partial.overview?.purpose && (
            <div className="rounded-2xl bg-subtle p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Purpose</p>
              <p className="mt-2 leading-relaxed">{partial.overview.purpose}</p>
            </div>
          )}
        </div>
      )}
      {sections.length > 0 && (
        <ol className="space-y-4">
          {sections.map((s, i) => (
            <li key={i} className="rounded-2xl border border-border p-5">
              {s.heading && (
                <p className="font-semibold">
                  <span className="mr-2 text-muted tabular-nums">{i + 1}.</span>
                  {s.heading}
                </p>
              )}
              {s.explanation && <p className="mt-2 leading-relaxed">{s.explanation}</p>}
              {Array.isArray(s.keyPoints) && s.keyPoints.length > 0 && (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
                  {s.keyPoints.filter(Boolean).map((point, j) => (
                    <li key={j}>{point}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
      <p className="flex items-center gap-2 text-sm text-muted">
        <span aria-hidden="true" className="inline-block h-4 w-1.5 animate-pulse rounded-sm bg-foreground" />
        Still writing: key information, results and exam questions follow.
      </p>
    </article>
  );
}

function SummarySkeleton() {
  return (
    <div aria-hidden="true" className="space-y-3">
      <div className="h-7 w-2/3 animate-pulse rounded-lg bg-subtle" />
      <div className="grid gap-3 md:grid-cols-2">
        <div className="h-24 animate-pulse rounded-2xl bg-subtle" />
        <div className="h-24 animate-pulse rounded-2xl bg-subtle" />
      </div>
      <div className="h-32 animate-pulse rounded-2xl bg-subtle" />
    </div>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
