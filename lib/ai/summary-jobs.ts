import "server-only";
import type { StudySummary } from "./schemas";
import type { SummaryEvent } from "./study-summary";

/**
 * Summaries being written right now, by cache key. A second request for the
 * same summary (another viewer, or the page opening while the background
 * generation after an upload is still running) joins the running job instead
 * of paying for a second one, and is shown its latest progress straight away.
 * Jobs finish and save to the cache even if every viewer has left.
 *
 * In-memory, so it covers one server process; on several instances a rare
 * duplicate generation is still possible (the cache write is an upsert).
 */
interface Job {
  done: Promise<StudySummary>;
  listeners: Set<(event: SummaryEvent) => void>;
  lastProgress?: SummaryEvent;
  lastPartial?: SummaryEvent;
}

const jobs = new Map<string, Job>();

export function runningSummary(key: string): Job | undefined {
  return jobs.get(key);
}

export function startSummaryJob(key: string, run: (emit: (event: SummaryEvent) => void) => Promise<StudySummary>): Job {
  const existing = jobs.get(key);
  if (existing) return existing;
  const job: Job = { done: Promise.resolve(null as unknown as StudySummary), listeners: new Set() };
  const emit = (event: SummaryEvent) => {
    if (event.type === "partial") job.lastPartial = event;
    else job.lastProgress = event;
    job.listeners.forEach((l) => l(event));
  };
  job.done = run(emit).finally(() => jobs.delete(key));
  // Nobody may be waiting (background generation): don't report the error as unhandled.
  job.done.catch(() => {});
  jobs.set(key, job);
  return job;
}

/** Follow a job's events; the latest progress and partial summary are replayed first. */
export function followSummaryJob(job: Job, listener: (event: SummaryEvent) => void): () => void {
  if (job.lastProgress) listener(job.lastProgress);
  if (job.lastPartial) listener(job.lastPartial);
  job.listeners.add(listener);
  return () => job.listeners.delete(listener);
}

export const summaryCacheKey = (materialId: string, optionsKey: string) => `${materialId}|${optionsKey}`;
