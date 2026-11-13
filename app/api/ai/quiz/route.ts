import { z } from "zod";
import { quizSchema } from "@/lib/ai/schemas";
import {
  aiActionSchema,
  aiErrorResponse,
  aiJson,
  cachedOrGenerate,
  generateCounted,
  inFlightKey,
  optionsKey,
  startAiRequest,
  withInFlight,
} from "@/lib/ai/server";
import { quiz } from "@/lib/ai/tools";
import { QUIZ_TYPES, type QuizType } from "@/lib/study-options";

export const maxDuration = 120;

const bodySchema = z.object({
  materialId: z.string(),
  action: aiActionSchema,
  count: z.number().int().min(1).max(30).default(12),
  types: z.enum(QUIZ_TYPES.map((t) => t.id)).default("mcq"),
  excludeTopics: z.array(z.string().max(200)).max(200).default([]),
  previousQuestions: z.array(z.string().max(1_000)).max(300).default([]),
});

/** Multiple choice keeps the key quizzes had before question types existed, so saved ones still open. */
const quizOptionsKey = (count: number, types: QuizType) => (types === "mcq" ? optionsKey({ count }) : optionsKey({ count, types }));

/**
 * lookup: the saved quiz for these options, or { questions: null }. Never calls the AI.
 * generate / regenerate: a quiz (one AI use unless a saved one is returned).
 */
export async function POST(request: Request) {
  try {
    const ctx = await startAiRequest(request, "quiz", bodySchema);
    const { action, count, types, excludeTopics, previousQuestions } = ctx.body;
    const key = quizOptionsKey(count, types);
    const generate = () => quiz(ctx.tool, { count, types, excludeTopics, previousQuestions });

    // "New quiz on different concepts" must avoid this student's earlier questions, so it is
    // never read from or written to the shared cache.
    const followUp = excludeTopics.length > 0 || previousQuestions.length > 0;
    if (followUp) {
      if (action === "lookup") return aiJson({ questions: null, cached: false });
      const result = await withInFlight(inFlightKey(ctx.userId, ctx.material.id, "quiz", `${key}:follow-up`), () =>
        generateCounted(ctx, "quiz", generate),
      );
      return aiJson({ ...result, cached: false });
    }

    const { result, cached } = await cachedOrGenerate(ctx, { tool: "quiz", optionsKey: key, action, schema: quizSchema, generate });
    if (!result) return aiJson({ questions: null, cached: false });
    return aiJson({ questions: result.questions, estimatedTopics: result.estimatedTopics ?? undefined, cached });
  } catch (err) {
    return aiErrorResponse(err);
  }
}
