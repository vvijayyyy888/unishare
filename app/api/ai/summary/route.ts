import { z } from "zod";
import { aiActionSchema, aiErrorResponse, aiJson, claimInFlight, inFlightKey, startAiRequest } from "@/lib/ai/server";
import { savedSummary, streamSummary, summaryFor, summaryOptionsKey, type SummarySource } from "@/lib/ai/summary-service";
import { StepTimer } from "@/lib/ai/timing";
import { recordActivity } from "@/lib/record-activity";
import { DEFAULT_SUMMARY_STYLE, SUMMARY_FORMATS, SUMMARY_LENGTHS } from "@/lib/study-options";

// Long documents are read in several parts before the summary is written.
export const maxDuration = 300;

const bodySchema = z.object({
  materialId: z.string(),
  action: aiActionSchema,
  style: z
    .object({
      format: z.enum(SUMMARY_FORMATS.map((f) => f.id)),
      length: z.enum(SUMMARY_LENGTHS.map((l) => l.id)),
      easy: z.boolean(),
    })
    .default(DEFAULT_SUMMARY_STYLE),
});

/**
 * action "lookup": the saved summary for these options as JSON ({ summary } or
 * { summary: null }). Never calls the AI.
 *
 * action "generate" / "regenerate": a saved summary (generate only) as JSON ({ summary, cached: true }),
 * at once and free. Otherwise the summary as it is written, streamed (lib/ai/stream.ts): "start" at
 * once, "progress" (what it is doing), "text" (each piece of the model's answer as it arrives), then
 * "done" with the finished, checked summary (exactly what is saved) or "error".
 * Problems found before streaming starts (login, limits, access, duplicates) are normal JSON errors.
 * Closing the stream (Cancel) stops the generation; with no result, it doesn't count.
 */
export async function POST(request: Request) {
  const timer = new StepTimer("summary", crypto.randomUUID());
  let source: SummarySource;
  let fileName = "";
  let userId = "";
  let release: (() => void) | undefined;
  try {
    const ctx = await timer.time("auth + load material", () => startAiRequest(request, "summary", bodySchema));
    const { action, style } = ctx.body;
    if (action === "lookup") {
      const summary = await savedSummary(ctx, style, timer);
      timer.finish(summary ? "lookup: saved" : "lookup: none");
      return aiJson({ summary });
    }
    fileName = ctx.material.fileName;
    userId = ctx.userId;
    // The same student can't start the same summary twice at once (double click, second tab).
    release = claimInFlight(inFlightKey(ctx.userId, ctx.material.id, "summary", summaryOptionsKey(style)));
    source = await summaryFor(ctx, { fresh: action === "regenerate", style, timer });
  } catch (err) {
    release?.();
    timer.finish("error");
    return aiErrorResponse(err);
  }

  if (source.kind === "cached") {
    release?.();
    timer.finish("cached");
    recordActivity(userId, "generate");
    return aiJson({ summary: source.summary, cached: true, fileName, timings: timer.forResponse() });
  }

  return streamSummary(request, source, { fileName, timer, onDone: () => recordActivity(userId, "generate"), onClose: () => release?.() });
}
