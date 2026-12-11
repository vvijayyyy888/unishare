import "server-only";
import { after } from "next/server";
import { isDefaultSummaryStyle, type SummaryStyle } from "../study-options";
import type { StudySummary } from "./schemas";
import { claimAiCall, optionsKey, readCache, refundAiCall, writeCache, type AiRequestContext } from "./server";
import { errorEvent, ndjsonResponse } from "./stream";
import { loadPdfForAi, shouldReadPdfFile, studySummary } from "./study-summary";
import { followSummaryJob, runningSummary, startSummaryJob, summaryCacheKey } from "./summary-jobs";
import type { StepTimer } from "./timing";
import { studySummarySchema } from "./schemas";

/**
 * Cache key of a summary's options. The default options keep the key every
 * summary had before options existed, so those saved summaries still open.
 */
export function summaryOptionsKey(style: SummaryStyle): string {
  return isDefaultSummaryStyle(style)
    ? optionsKey({ format: "study" })
    : optionsKey({ format: style.format, length: style.length, easy: style.easy ? 1 : 0 });
}

export type SummarySource =
  | { kind: "cached"; summary: StudySummary }
  | { kind: "job"; job: NonNullable<ReturnType<typeof runningSummary>>; joined: boolean };

/** The saved summary for these options, or null. Never calls the AI. */
export async function savedSummary(ctx: AiRequestContext<unknown>, style: SummaryStyle, timer: StepTimer) {
  const key = { materialId: ctx.material.id, tool: "summary" as const, optionsKey: summaryOptionsKey(style) };
  return timer.time("cache read", () => readCache(ctx.supabase, key, studySummarySchema));
}

/**
 * The material's summary for an explicit Generate (or Regenerate): from the
 * cache (Generate only), from a generation already running for another
 * student (joined, not repeated or counted), or a new one, which counts as
 * one AI use. A new one stops when every viewer has cancelled or left; if it
 * stops before a result, the use is given back.
 */
export async function summaryFor(
  ctx: AiRequestContext<unknown>,
  { fresh = false, style, timer }: { fresh?: boolean; style: SummaryStyle; timer: StepTimer },
): Promise<SummarySource> {
  const key = { materialId: ctx.material.id, tool: "summary" as const, optionsKey: summaryOptionsKey(style) };
  const jobKey = summaryCacheKey(key.materialId, key.optionsKey);

  const running = runningSummary(jobKey);
  if (running) return { kind: "job", job: running, joined: true };
  if (!fresh) {
    const cached = await timer.time("cache read", () => readCache(ctx.supabase, key, studySummarySchema));
    if (cached) return { kind: "cached", summary: cached };
  }

  const claimId = await timer.time("claim daily call", () => claimAiCall(ctx.supabase, "summary"));
  console.info("[ai] AI call: summary");
  const job = startSummaryJob(jobKey, async (emit, signal) => {
    try {
      const pdf = shouldReadPdfFile(ctx.material, ctx.material.content)
        ? await timer.time("download PDF", () => loadPdfForAi(ctx.supabase, ctx.material, ctx.tool.provider))
        : null;
      // The job's own signal: it stops when nobody is waiting for it any more.
      const summary = await studySummary({ ...ctx.tool, signal }, pdf, ctx.material.content, { timer, onEvent: emit, style });
      await timer.time("cache write", () => writeCache(key, summary, ctx.tool.provider));
      timer.finish("generated");
      return summary;
    } catch (err) {
      if (signal.aborted) {
        timer.finish("cancelled");
        await refundAiCall(claimId);
      }
      throw err;
    }
  });
  // Hosting platforms that stop work after the response: keep the job alive until it ends.
  after(() => job.done.catch(() => {}));
  return { kind: "job", job, joined: false };
}

/**
 * A summary being written, streamed to one viewer (lib/ai/stream.ts): its progress and each piece
 * of its text as it arrives (what was written before they joined comes first), then the finished
 * summary or an error. When the viewer cancels or leaves, they stop following; the job stops when
 * nobody follows it. `onDone` runs if this viewer gets the finished summary; `onClose` runs once at the end.
 */
export function streamSummary(
  request: Request,
  source: Extract<SummarySource, { kind: "job" }>,
  { fileName, timer, onDone, onClose }: { fileName: string; timer: StepTimer; onDone?: () => void; onClose?: () => void },
): Response {
  return ndjsonResponse(
    request,
    async (send, signal) => {
      if (source.joined) send({ type: "progress", stage: "writing", message: "This summary is already being written, joining in…" });
      const unfollow = followSummaryJob(source.job, send);
      signal.addEventListener("abort", unfollow, { once: true });
      try {
        const summary = await source.job.done;
        send({ type: "done", summary, cached: false, fileName, timings: timer.forResponse() });
        if (!signal.aborted) onDone?.();
      } catch (err) {
        const event = errorEvent(err, "summary");
        timer.finish(`error: ${event.code}`);
        send(event);
      } finally {
        unfollow();
      }
    },
    onClose,
  );
}
