import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { aiErrorResponse, startAiRequest } from "@/lib/ai/server";
import { summaryFor } from "@/lib/ai/summary-service";
import { followSummaryJob } from "@/lib/ai/summary-jobs";
import { StepTimer } from "@/lib/ai/timing";

// Long documents are read in several parts before the summary is written.
export const maxDuration = 300;

const bodySchema = z.object({ materialId: z.string(), fresh: z.boolean().default(false) });

/**
 * The study summary as a stream of NDJSON lines:
 *   {"type":"progress","message":"Reading section 2 of 5…", ...}   what is happening
 *   {"type":"partial","summary":{...}}                             the summary so far, as it is written
 *   {"type":"done","summary":{...},"cached":false}                 the finished, checked summary
 *   {"type":"error","message":"...","code":"busy"}
 * Problems found before streaming starts (login, limits, access) are normal JSON errors.
 */
export async function POST(request: Request) {
  const timer = new StepTimer("summary", crypto.randomUUID());
  let source;
  let fileName = "";
  try {
    const ctx = await timer.time("auth + load material", () => startAiRequest(request, "summary", bodySchema));
    fileName = ctx.material.fileName;
    source = await summaryFor(ctx, { fresh: ctx.body.fresh, timer });
  } catch (err) {
    timer.finish("error");
    return aiErrorResponse(err);
  }

  const encoder = new TextEncoder();
  let unfollow: (() => void) | undefined;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: object) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The viewer left; the job keeps going and is saved to the cache.
        }
      };
      if (source.kind === "cached") {
        timer.finish("cached");
        send({ type: "done", summary: source.summary, cached: true, fileName, timings: timer.forResponse() });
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
        if (!(err instanceof AiError)) console.error("[ai] summary failed", err);
        timer.finish(`error: ${e.code}`);
        send({ type: "error", message: e.message, code: e.code });
      } finally {
        unfollow?.();
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
    cancel() {
      unfollow?.();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
