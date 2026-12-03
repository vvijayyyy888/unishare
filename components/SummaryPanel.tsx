"use client";

import { memo, useEffect, useState } from "react";
import { generateSummary, lookupSummary, type StudySummary } from "@/lib/ai";
import { parsePartialJson } from "@/lib/ai/partial-json";
import { studySummaryToMarkdown } from "@/lib/study-summary-text";
import {
  DEFAULT_SUMMARY_STYLE,
  SUMMARY_FORMATS,
  SUMMARY_LENGTHS,
  summaryStyleId,
  type SummaryStyle,
} from "@/lib/study-options";
import { cancelGeneration, lookupSaved, perFrame, startGeneration, useToolRun } from "@/lib/study-tools";
import FollowLatest from "./FollowLatest";
import GenerateBar, { Choice } from "./GenerateBar";
import GenerationStatus, { type GenerationState } from "./GenerationStatus";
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
        // The summary's JSON as it arrives, shown parsed so far, at most once per frame.
        let text = "";
        const show = perFrame(() => report({ partial: parsePartialJson(text) ?? null }));
        try {
          const { summary, cached } = await generateSummary(materialId, {
            action: regenerate ? "regenerate" : "generate",
            style,
            signal,
            onEvent: (event) => {
              if (event.type === "progress") report({ progress: event.message });
              if (event.type === "text") {
                text += event.text;
                show();
              }
            },
          });
          return { result: summary, cached };
        } catch (err) {
          // Everything that arrived stays on screen with the error.
          if (text) show.flush();
          throw err;
        }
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
  // Stopped part-way: what was written stays, marked as interrupted.
  const interrupted = !busy ? ((run.error?.partial as Partial<StudySummary> | undefined) ?? null) : null;
  const progress = run.running?.progress ?? null;
  const status: GenerationState | null = busy
    ? live
      ? "writing"
      : "starting"
    : interrupted
      ? "interrupted"
      : run.finished === optionsId && run.shown?.optionsId === optionsId
        ? "done"
        : null;
  // Read out once at the start and once at the end, never per piece.
  const announcement = notice ?? run.notice ?? (busy ? "Generating the summary…" : status === "done" ? "Summary ready." : "");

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
        {announcement}
      </p>
      {(notice || run.notice) && !busy && <p className="-mt-3 text-sm text-muted">{notice ?? run.notice}</p>}

      {run.error && !busy && (
        <div role="alert" className="rounded-2xl border-l-4 border-danger-border bg-danger-soft px-4 py-3 text-sm">
          {interrupted && "Generation was interrupted. "}
          {run.error.message}
        </div>
      )}

      {status && (
        <GenerationStatus
          state={status}
          detail={busy && !live ? (progress ?? (run.running?.regenerate ? "Starting a fresh summary…" : null)) : null}
          warn={busy && !!progress?.startsWith("The AI is busy")}
        />
      )}

      {live || interrupted ? <LiveSummary partial={(live ?? interrupted)!} writing={busy} /> : busy && !summary && <SummarySkeleton />}
      {busy && <FollowLatest version={live} />}

      {summary && !live && !interrupted && (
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

type LivePart = Partial<StudySummary["sections"][number]>;

/** Only text is shown: a half-written answer can hold anything where text belongs. */
const str = (value: unknown) => (typeof value === "string" ? value : "");

const sameList = (a: unknown, b: unknown) => (Array.isArray(a) ? a.join("\n") : "") === (Array.isArray(b) ? b.join("\n") : "");

/**
 * One section of the summary being written. Each update parses the text so far into new objects,
 * so sections are compared by content: only the one still being written renders again.
 */
const LiveSection = memo(
  function LiveSection({ index, section }: { index: number; section: LivePart }) {
    const heading = str(section.heading);
    const explanation = str(section.explanation);
    return (
      <li className="rounded-2xl border border-border p-5">
        {heading && (
          <p className="font-semibold">
            <span className="mr-2 text-muted tabular-nums">{index + 1}.</span>
            {heading}
          </p>
        )}
        {explanation && <p className="mt-2 leading-relaxed">{explanation}</p>}
        {Array.isArray(section.keyPoints) && section.keyPoints.length > 0 && (
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
            {section.keyPoints.filter((point) => typeof point === "string" && point).map((point, j) => (
              <li key={j}>{point}</li>
            ))}
          </ul>
        )}
      </li>
    );
  },
  (a, b) =>
    a.index === b.index &&
    a.section.heading === b.section.heading &&
    a.section.explanation === b.section.explanation &&
    sameList(a.section.keyPoints, b.section.keyPoints),
);

/**
 * The summary as it is being written (`writing`), or as far as it got before it was interrupted:
 * whatever parts have arrived. Everything is plain text (the model's words are never read as HTML or
 * markdown), so a half-written phrase can't break the page.
 */
export function LiveSummary({ partial, writing }: { partial: Partial<StudySummary>; writing: boolean }) {
  const sections = (Array.isArray(partial.sections) ? partial.sections : []).filter((s) => s && (str(s.heading) || str(s.explanation)));
  const title = str(partial.title);
  const topic = str(partial.overview?.topic);
  const purpose = str(partial.overview?.purpose);
  return (
    <article aria-busy={writing} aria-label={writing ? "Summary being written" : "Summary, interrupted"} className="space-y-6">
      {title && <h4 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{title}</h4>}
      {(topic || purpose) && (
        <div className="grid gap-4 md:grid-cols-2">
          {topic && (
            <div className="rounded-2xl bg-subtle p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">What it&apos;s about</p>
              <p className="mt-2 leading-relaxed">{topic}</p>
            </div>
          )}
          {purpose && (
            <div className="rounded-2xl bg-subtle p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Purpose</p>
              <p className="mt-2 leading-relaxed">{purpose}</p>
            </div>
          )}
        </div>
      )}
      {sections.length > 0 && (
        <ol className="space-y-4">
          {sections.map((s, i) => (
            <LiveSection key={i} index={i} section={s} />
          ))}
        </ol>
      )}
      {writing && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <span aria-hidden="true" className="inline-block h-4 w-1.5 rounded-sm bg-foreground motion-safe:animate-pulse" />
          Still writing: key information, results and exam questions follow.
        </p>
      )}
    </article>
  );
}

function SummarySkeleton() {
  return (
    <div aria-hidden="true" className="space-y-3">
      <div className="h-7 w-2/3 rounded-lg bg-subtle motion-safe:animate-pulse" />
      <div className="grid gap-3 md:grid-cols-2">
        <div className="h-24 rounded-2xl bg-subtle motion-safe:animate-pulse" />
        <div className="h-24 rounded-2xl bg-subtle motion-safe:animate-pulse" />
      </div>
      <div className="h-32 rounded-2xl bg-subtle motion-safe:animate-pulse" />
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
