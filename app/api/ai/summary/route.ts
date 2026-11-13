import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { aiActionSchema, aiErrorResponse, aiJson, claimInFlight, inFlightKey, startAiRequest } from "@/lib/ai/server";
import { savedSummary, summaryFor, summaryOptionsKey } from "@/lib/ai/summary-service";
import { followSummaryJob } from "@/lib/ai/summary-jobs";
import { StepTimer } from "@/lib/ai/timing";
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
 * action "generate" / "regenerate": the summary as a stream of NDJSON lines:
 *   {"type":"progress","message":"Reading section 2 of 5…", ...}   what is happening
 *   {"type":"partial","summary":{...}}                             the summary so far, as it is written
 *   {"type":"done","summary":{...},"cached":false}                 the finished, checked summary
 *   {"type":"error","message":"...","code":"busy"}
 * Problems found before streaming starts (login, limits, access, duplicates) are normal JSON errors.
 * Closing the stream (Cancel) stops the generation; with no result, it doesn't count.
 */
export async function POST(request: Request) {
  const timer = new StepTimer("summary", crypto.randomUUID());
  let source;
  let fileName = "";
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
    // The same student can't start the same summary twice at once (double click, second tab).
    release = claimInFlight(inFlightKey(ctx.userId, ctx.material.id, "summary", summaryOptionsKey(style)));
    source = await summaryFor(ctx, { fresh: action === "regenerate", style, timer });
  } catch (err) {
    release?.();
    timer.finish("error");
    return aiErrorResponse(err);
  }

  const encoder = new TextEncoder();
  let unfollow: (() => void) | undefined;
  const stop = () => {
    unfollow?.();
    release?.();
  };
  // Some runtimes signal a closed connection on the request rather than by cancelling the stream.
  request.signal.addEventListener("abort", stop, { once: true });
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: object) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The viewer left.
        }
      };
      if (source.kind === "cached") {
        timer.finish("cached");
        send({ type: "done", summary: source.summary, cached: true, fileName, timings: timer.forResponse() });
        stop();
        controller.close();
        return;
      }
      if (source.joined) send({ type: "progress", stage: "writing", message: "This summary is already being written, joining in…" });
      unfollow = followSummaryJob(source.job, send);
      try {
        const summary = await source.job.done;
        send({ type: "done", summary, cached: false, fileName, timings: timer.forResponse() });
      } catch (err) {
        const e = err instanceof AiError ? err : new AiError("failed");
        if (!(err instanceof AiError) && !(err instanceof Error && err.name === "AbortError")) console.error("[ai] summary failed", err);
        timer.finish(`error: ${e.code}`);
        send({ type: "error", message: e.message, code: e.code });
      } finally {
        stop();
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
    // The viewer cancelled or left: stop following (the job stops when nobody follows it).
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
