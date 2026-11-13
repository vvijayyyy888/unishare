import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { aiErrorResponse, aiJson, startAiRequest } from "@/lib/ai/server";
import { summaryFor } from "@/lib/ai/summary-service";
import { StepTimer } from "@/lib/ai/timing";

export const maxDuration = 300;

const bodySchema = z.object({ materialId: z.string() });

/**
 * Start writing a material's summary in the background (called right after it
 * is published), so it is usually ready by the time someone opens it. Returns
 * at once; the summary is saved to the cache when it is done. Uses one of the
 * uploader's daily AI calls, and quietly does nothing when none are left.
 */
export async function POST(request: Request) {
  const timer = new StepTimer("summary-prefetch", crypto.randomUUID());
  try {
    const ctx = await startAiRequest(request, "summary", bodySchema);
    const source = await summaryFor(ctx, { timer });
    const status = source.kind === "cached" ? "cached" : source.joined ? "running" : "started";
    return aiJson({ status }, status === "started" ? 202 : 200);
  } catch (err) {
    if (err instanceof AiError && err.code === "daily_limit") return aiJson({ status: "skipped" }, 200);
    return aiErrorResponse(err);
  }
}
