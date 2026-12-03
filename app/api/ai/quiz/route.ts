import { z } from "zod";
import { quizResponse } from "@/lib/ai/quiz-stream";
import { aiActionSchema, aiErrorResponse, startAiRequest } from "@/lib/ai/server";
import { QUIZ_TYPES } from "@/lib/study-options";

export const maxDuration = 120;

const bodySchema = z.object({
  materialId: z.string(),
  action: aiActionSchema,
  count: z.number().int().min(1).max(30).default(12),
  types: z.enum(QUIZ_TYPES.map((t) => t.id)).default("mcq"),
  excludeTopics: z.array(z.string().max(200)).max(200).default([]),
  previousQuestions: z.array(z.string().max(1_000)).max(300).default([]),
});

/**
 * lookup: the saved quiz for these options, or { questions: null }. Never calls the AI.
 * generate / regenerate: a saved quiz as JSON (generate only, free), or a new quiz (one AI use),
 * streamed question by question (lib/ai/quiz-stream.ts, lib/ai/stream.ts).
 */
export async function POST(request: Request) {
  try {
    const ctx = await startAiRequest(request, "quiz", bodySchema);
    return await quizResponse(request, ctx);
  } catch (err) {
    return aiErrorResponse(err);
  }
}
