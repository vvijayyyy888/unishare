import "server-only";
import type { StudySummary } from "./schemas";
import type { SummaryEvent } from "./study-summary";

/**
 * Summaries being written right now, by cache key. A second request for the
 * same summary from another student joins the running job instead of paying
 * for a second one, and is shown its latest progress straight away.
 *
 * A job runs only while someone is watching it: when every viewer has
 * cancelled or left (and nobody rejoins within a few seconds), the job is
 * aborted, so no AI work continues for a summary nobody asked to finish.
 *
 * In-memory, so it covers one server process; on several instances a rare
 * duplicate generation is still possible (the cache write is an upsert).
 */
interface Job {
  done: Promise<StudySummary>;
  listeners: Set<(event: SummaryEvent) => void>;
  lastProgress?: SummaryEvent;
  /** The summary's text so far, for viewers who join while it is written. */
  text: string;
  controller: AbortController;
  settled: boolean;
  abortTimer?: ReturnType<typeof setTimeout>;
}

/** How long a job keeps running with no viewer (a reload can rejoin within this time). */
const ORPHAN_GRACE_MS = 3000;

const jobs = new Map<string, Job>();

export function runningSummary(key: string): Job | undefined {
  return jobs.get(key);
}

export function startSummaryJob(
  key: string,
  run: (emit: (event: SummaryEvent) => void, signal: AbortSignal) => Promise<StudySummary>,
): Job {
  const existing = jobs.get(key);
  if (existing) return existing;
  const job: Job = {
    done: Promise.resolve(null as unknown as StudySummary),
    listeners: new Set(),
    text: "",
    controller: new AbortController(),
    settled: false,
  };
  const emit = (event: SummaryEvent) => {
    if (event.type === "text") job.text += event.text;
    else job.lastProgress = event;
    job.listeners.forEach((l) => l(event));
  };
  job.done = run(emit, job.controller.signal).finally(() => {
    job.settled = true;
    clearTimeout(job.abortTimer);
    jobs.delete(key);
  });
  // The error is reported to each viewer; don't also report it as unhandled.
  job.done.catch(() => {});
  jobs.set(key, job);
  return job;
}

/**
 * Follow a job's events; the latest progress and the text so far are replayed
 * first. The returned function stops following; when the last viewer stops,
 * the job is aborted after a short grace period.
 */
export function followSummaryJob(job: Job, listener: (event: SummaryEvent) => void): () => void {
  if (job.lastProgress) listener(job.lastProgress);
  if (job.text) listener({ type: "text", text: job.text });
  job.listeners.add(listener);
  clearTimeout(job.abortTimer);
  let following = true;
  return () => {
    if (!following) return;
    following = false;
    job.listeners.delete(listener);
    if (job.listeners.size === 0 && !job.settled) {
      job.abortTimer = setTimeout(() => {
        if (job.listeners.size === 0 && !job.settled) {
          console.info("[ai] summary cancelled: nobody is waiting for it");
          job.controller.abort(new DOMException("Cancelled", "AbortError"));
        }
      }, ORPHAN_GRACE_MS);
    }
  };
}

export const summaryCacheKey = (materialId: string, optionsKey: string) => `${materialId}|${optionsKey}`;
