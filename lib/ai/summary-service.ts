import "server-only";
import { after } from "next/server";
import type { StudySummary } from "./schemas";
import { claimAiCall, optionsKey, readCache, writeCache, type AiRequestContext } from "./server";
import { loadPdfForAi, shouldReadPdfFile, studySummary } from "./study-summary";
import { runningSummary, startSummaryJob, summaryCacheKey } from "./summary-jobs";
import type { StepTimer } from "./timing";
import { studySummarySchema } from "./schemas";

/** One saved summary per material (the structured study summary has no length option). */
export const SUMMARY_OPTIONS_KEY = optionsKey({ format: "study" });

export type SummarySource =
  | { kind: "cached"; summary: StudySummary }
  | { kind: "job"; job: NonNullable<ReturnType<typeof runningSummary>>; joined: boolean };

/**
 * The material's summary: from the cache, from a generation already running
 * (joined, not repeated), or from a new one. A new one counts as one AI call
 * and runs to the end and is cached even if the viewer leaves; `after` keeps
 * it alive on hosting platforms that would otherwise stop after the response.
 */
export async function summaryFor(
  ctx: AiRequestContext<unknown>,
  { fresh = false, timer }: { fresh?: boolean; timer: StepTimer },
): Promise<SummarySource> {
  const key = { materialId: ctx.material.id, tool: "summary" as const, optionsKey: SUMMARY_OPTIONS_KEY };
  const jobKey = summaryCacheKey(key.materialId, key.optionsKey);

  const running = runningSummary(jobKey);
  if (running) return { kind: "job", job: running, joined: true };
  if (!fresh) {
    const cached = await timer.time("cache read", () => readCache(ctx.supabase, key, studySummarySchema));
    if (cached) return { kind: "cached", summary: cached };
  }

  await timer.time("claim daily call", () => claimAiCall(ctx.supabase, "summary"));
  const job = startSummaryJob(jobKey, async (emit) => {
    const pdf = shouldReadPdfFile(ctx.material, ctx.material.content)
      ? await timer.time("download PDF", () => loadPdfForAi(ctx.supabase, ctx.material, ctx.tool.provider))
      : null;
    // No request signal: the summary should finish (and be saved) even if the viewer leaves.
    const summary = await studySummary({ ...ctx.tool, signal: undefined }, pdf, ctx.material.content, { timer, onEvent: emit });
    await timer.time("cache write", () => writeCache(key, summary, ctx.tool.provider));
    timer.finish("generated");
    return summary;
  });
  after(() => job.done.catch(() => {}));
  return { kind: "job", job, joined: false };
}
