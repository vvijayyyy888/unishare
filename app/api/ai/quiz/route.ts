import { z } from "zod";
import { quizSchema } from "@/lib/ai/schemas";
import { aiErrorResponse, aiJson, cachedOrGenerate, optionsKey, startAiRequest, withDailyLimit } from "@/lib/ai/server";
import { quiz } from "@/lib/ai/tools";

export const maxDuration = 120;

const bodySchema = z.object({
  materialId: z.string(),
  count: z.number().int().min(1).max(30).default(12),
  excludeTopics: z.array(z.string().max(200)).max(200).default([]),
  previousQuestions: z.array(z.string().max(1_000)).max(300).default([]),
});

export async function POST(request: Request) {
  try {
    const ctx = await startAiRequest(request, "quiz", bodySchema);
    const { count, excludeTopics, previousQuestions } = ctx.body;
    const generate = () => quiz(ctx.tool, { count, excludeTopics, previousQuestions });

    // A regenerated quiz must avoid this user's earlier questions, so it is
    // never read from or written to the shared cache.
    const regenerating = excludeTopics.length > 0 || previousQuestions.length > 0;
    if (regenerating) {
      const result = await withDailyLimit(ctx.supabase, "quiz", generate);
      return aiJson({ ...result, cached: false });
    }

    const { result, cached } = await cachedOrGenerate(ctx, {
      tool: "quiz",
      optionsKey: optionsKey({ count }),
      schema: quizSchema,
      generate,
    });
    return aiJson({ questions: result.questions, estimatedTopics: result.estimatedTopics ?? undefined, cached });
  } catch (err) {
    return aiErrorResponse(err);
  }
}
