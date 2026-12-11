import { z } from "zod";
import { mindMapSchema } from "@/lib/ai/schemas";
import { aiActionSchema, aiErrorResponse, aiJson, cachedOrGenerate, optionsKey, startAiRequest } from "@/lib/ai/server";
import { mindMap } from "@/lib/ai/tools";
import { recordActivity } from "@/lib/record-activity";

export const maxDuration = 60;

const bodySchema = z.object({ materialId: z.string(), action: aiActionSchema });

/** lookup: the saved mind map or { mindmap: null } (no AI call). generate / regenerate: see cachedOrGenerate. */
export async function POST(request: Request) {
  try {
    const ctx = await startAiRequest(request, "mindmap", bodySchema);
    const { result, cached } = await cachedOrGenerate(ctx, {
      tool: "mindmap",
      // v2: notes, markers and summaries (older cached maps are regenerated once).
      optionsKey: optionsKey({ format: "xmind" }),
      action: ctx.body.action,
      schema: mindMapSchema,
      generate: () => mindMap(ctx.tool),
    });
    if (ctx.body.action !== "lookup") recordActivity(ctx.userId, "generate");
    return aiJson({ mindmap: result, cached });
  } catch (err) {
    return aiErrorResponse(err);
  }
}
