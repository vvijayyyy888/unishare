"use client";

import { useEffect, useState } from "react";
import { generateSummary, lookupSummary, type StudySummary } from "@/lib/ai";
import { studySummaryToMarkdown } from "@/lib/study-summary-text";
import {
  DEFAULT_SUMMARY_STYLE,
  SUMMARY_FORMATS,
  SUMMARY_LENGTHS,
  summaryStyleId,
  type SummaryStyle,
} from "@/lib/study-options";
import { cancelGeneration, lookupSaved, startGeneration, useToolRun } from "@/lib/study-tools";
import GenerateBar, { Choice } from "./GenerateBar";
import StudySummaryView, { SUMMARY_PARTS } from "./StudySummaryView";

interface Props {
  materialId: string;
  fileName: string;
}

/** The options last chosen per material, kept while switching tabs. */
const chosenStyles = new Map<string, SummaryStyle>();

const styleLabel = (id: string) => {
  const [format, length, easy] = id.split("|");
  return [
    SUMMARY_FORMATS.find((f) => f.id === format)?.label,
    SUMMARY_LENGTHS.find((l) => l.id === length)?.label,
    easy === "1" ? "Easy explanation" : null,
  ]
    .filter(Boolean)
    .join(" · ");
};

/**
 * The study summary tab. Opens ready to generate: it shows a saved summary
 * for the chosen options if one exists (no AI call), and only the Generate
 * button calls the AI.
 */
export default function SummaryPanel({ materialId, fileName }: Props) {
  const [style, setStyleState] = useState<SummaryStyle>(() => chosenStyles.get(materialId) ?? DEFAULT_SUMMARY_STYLE);
  const setStyle = (next: SummaryStyle) => {
    chosenStyles.set(materialId, next);
    setStyleState(next);
  };
  const run = useToolRun<StudySummary>(materialId, "summary");
  const [notice, setNotice] = useState<string | null>(null);
  const optionsId = summaryStyleId(style);

  // Show a saved summary for these options, if there is one. A database read, never an AI call.
  useEffect(() => {
    void lookupSaved(materialId, "summary", optionsId, (signal) => lookupSummary(materialId, style, signal));
  }, [materialId, optionsId, style]);

  const summary = run.shown?.result ?? null;
  const busy = !!run.running;
  const action = !run.shown ? "generate" : run.shown.optionsId === optionsId ? "regenerate" : "changed";

  function generate() {
    setNotice(null);
    const regenerate = action === "regenerate";
    void startGeneration<StudySummary>(materialId, "summary", {
      optionsId,
      regenerate,
      run: async (signal, report) => {
        const { summary, cached } = await generateSummary(materialId, {
          action: regenerate ? "regenerate" : "generate",
          style,
          signal,
          onEvent: (event) => {
            if (event.type === "progress") report({ progress: event.message });
            if (event.type === "partial") report({ partial: event.summary });
          },
        });
        return { result: summary, cached };
      },
    });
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

  const live = busy ? (run.running?.partial as Partial<StudySummary> | null) : null;

  return (
    <div className="space-y-6">
      <GenerateBar
        description={
          <>
            A structured study summary of <span className="font-medium text-foreground">{fileName}</span>: sections, key facts, results and
            likely exam questions. Choose how you want it, then generate.
          </>
        }
        action={action}
        running={busy}
        runningLabel="Writing…"
        saved={!!run.shown?.saved && run.shown.optionsId === optionsId}
        checking={run.checking === optionsId}
        loginRequired={run.loginRequired}
        onGenerate={generate}
        onCancel={() => cancelGeneration(materialId, "summary")}
      >
        <Choice legend="Format" value={style.format} options={SUMMARY_FORMATS} onChange={(format) => setStyle({ ...style, format })} disabled={busy} />
        <Choice legend="Length" value={style.length} options={SUMMARY_LENGTHS} onChange={(length) => setStyle({ ...style, length })} disabled={busy} />
        <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            checked={style.easy}
            onChange={(e) => setStyle({ ...style, easy: e.target.checked })}
            disabled={busy}
            className="h-4 w-4 accent-[var(--color-primary)]"
          />
          Easy explanation <span className="text-muted">(simplest words, every term explained)</span>
        </label>
      </GenerateBar>

      <p role="status" className="sr-only">
        {notice ?? run.notice ?? ""}
      </p>
      {(notice || run.notice) && !busy && <p className="-mt-3 text-sm text-muted">{notice ?? run.notice}</p>}

      {run.error && !busy && (
        <div role="alert" className="rounded-2xl border-l-4 border-danger-border bg-danger-soft px-4 py-3 text-sm">
          {run.error.message}
        </div>
      )}

      {busy && <Progress message={run.running?.progress ?? null} regenerating={!!run.running?.regenerate} />}

      {live ? <LiveSummary partial={live} /> : busy && !summary && <SummarySkeleton />}

      {summary && !live && (
        <article aria-busy={busy} className={busy ? "pointer-events-none opacity-40 transition-opacity" : "transition-opacity"}>
          {run.shown && run.shown.optionsId !== optionsId && !busy && (
            <p className="mb-4 rounded-xl bg-subtle px-3 py-2 text-sm text-muted">
              Showing the summary for <span className="font-medium text-foreground">{styleLabel(run.shown.optionsId)}</span>. Use{" "}
              <span className="font-medium text-foreground">Generate with these settings</span> for your new choice.
            </p>
          )}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h4 className="min-w-0 flex-1 text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{summary.title}</h4>
            <div className="flex gap-2">
              <button type="button" onClick={copy} disabled={busy} className="btn-secondary px-4 py-2">
                <Icon d="M8 8h12v12H8zM16 8V4H4v12h4" />
                Copy
              </button>
              <button type="button" onClick={download} disabled={busy} className="btn-secondary px-4 py-2">
                <Icon d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" />
                Download
              </button>
            </div>
          </div>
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
      <span className="font-medium">{message ?? (regenerating ? "Starting a fresh summary…" : "Starting…")}</span>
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
