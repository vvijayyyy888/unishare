import { z } from "zod";
import { conceptsSchema } from "@/lib/ai/schemas";
import { aiErrorResponse, aiJson, cachedOrGenerate, optionsKey, startAiRequest } from "@/lib/ai/server";
import { concepts } from "@/lib/ai/tools";

export const maxDuration = 60;

const bodySchema = z.object({ materialId: z.string(), fresh: z.boolean().default(false) });

export async function POST(request: Request) {
  try {
    const ctx = await startAiRequest(request, "concepts", bodySchema);
    const { result, cached } = await cachedOrGenerate(ctx, {
      tool: "concepts",
      optionsKey: optionsKey({}),
      fresh: ctx.body.fresh,
      schema: conceptsSchema.shape.concepts,
      generate: () => concepts(ctx.tool),
    });
    return aiJson({ concepts: result, cached });
  } catch (err) {
    return aiErrorResponse(err);
  }
}
