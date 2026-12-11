import { z } from "zod";
import { conceptsSchema } from "@/lib/ai/schemas";
import { aiActionSchema, aiErrorResponse, aiJson, cachedOrGenerate, optionsKey, startAiRequest } from "@/lib/ai/server";
import { concepts } from "@/lib/ai/tools";
import { recordActivity } from "@/lib/record-activity";

export const maxDuration = 60;

const bodySchema = z.object({ materialId: z.string(), action: aiActionSchema });

/** lookup: the saved concepts or { concepts: null } (no AI call). generate / regenerate: see cachedOrGenerate. */
export async function POST(request: Request) {
  try {
    const ctx = await startAiRequest(request, "concepts", bodySchema);
    const { result, cached } = await cachedOrGenerate(ctx, {
      tool: "concepts",
      optionsKey: optionsKey({}),
      action: ctx.body.action,
      schema: conceptsSchema.shape.concepts,
      generate: () => concepts(ctx.tool),
    });
    if (ctx.body.action !== "lookup") recordActivity(ctx.userId, "generate");
    return aiJson({ concepts: result, cached });
  } catch (err) {
    return aiErrorResponse(err);
  }
}
