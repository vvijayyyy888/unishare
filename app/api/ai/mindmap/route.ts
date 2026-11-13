import { z } from "zod";
import { mindMapSchema } from "@/lib/ai/schemas";
import { aiErrorResponse, aiJson, cachedOrGenerate, optionsKey, startAiRequest } from "@/lib/ai/server";
import { mindMap } from "@/lib/ai/tools";

export const maxDuration = 60;

const bodySchema = z.object({ materialId: z.string(), fresh: z.boolean().default(false) });

export async function POST(request: Request) {
  try {
    const ctx = await startAiRequest(request, "mindmap", bodySchema);
    const { result, cached } = await cachedOrGenerate(ctx, {
      tool: "mindmap",
      // v2: notes, markers and summaries (older cached maps are regenerated once).
      optionsKey: optionsKey({ format: "xmind" }),
      fresh: ctx.body.fresh,
      schema: mindMapSchema,
      generate: () => mindMap(ctx.tool),
    });
    return aiJson({ mindmap: result, cached });
  } catch (err) {
    return aiErrorResponse(err);
  }
}
