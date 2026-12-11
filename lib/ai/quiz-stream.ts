import "server-only";
import { recordActivity } from "../record-activity";
import type { QuizType } from "../study-options";
import { quizSchema } from "./schemas";
import { aiJson, claimCounted, claimInFlight, inFlightKey, optionsKey, readCache, writeCache, type AiAction, type AiRequestContext } from "./server";
import { errorEvent, ndjsonResponse } from "./stream";
import { quiz, type QuizRequest } from "./tools";

export interface QuizBody extends QuizRequest {
  materialId: string;
  action: AiAction;
}

/** Multiple choice keeps the key quizzes had before question types existed, so saved ones still open. */
const quizOptionsKey = (count: number, types: QuizType) => (types === "mcq" ? optionsKey({ count }) : optionsKey({ count, types }));

/** What the quiz route uses from the rest of the app; tests pass fakes (tests/unit/ai). */
export interface QuizDeps {
  readCache: typeof readCache;
  writeCache: typeof writeCache;
  claimCounted: typeof claimCounted;
  quiz: typeof quiz;
  /** Counts a finished quiz on the activity heatmap (lib/record-activity.ts). */
  record?: typeof recordActivity;
}

const APP: QuizDeps = { readCache, writeCache, claimCounted, quiz, record: recordActivity };

/**
 * The quiz route after its login and access checks (app/api/ai/quiz):
 *   lookup                  the saved quiz for these options, or { questions: null }. Never calls the AI.
 *   generate, saved quiz    the saved quiz as JSON, at once and free.
 *   generate / regenerate   one AI use, streamed (lib/ai/stream.ts): a "question" event for each question as
 *                           soon as it is written and passes the question schema, then "done" with the
 *                           finished quiz, checked as a whole: exactly what is saved. Nothing partial is saved.
 * "New quiz on different concepts" (excludeTopics or previousQuestions) must avoid this student's earlier
 * questions, so it is never read from or written to the shared cache. The same generation twice at once is
 * refused, and the daily limit is checked, before the stream opens (plain JSON errors, as before). Closing the
 * stream (Cancel) aborts the AI call, and the use is given back if the quiz wasn't finished.
 */
export async function quizResponse(request: Request, ctx: AiRequestContext<QuizBody>, deps: QuizDeps = APP): Promise<Response> {
  const { action, count, types, excludeTopics, previousQuestions } = ctx.body;
  const key = quizOptionsKey(count, types);
  const followUp = excludeTopics.length > 0 || previousQuestions.length > 0;
  const cacheKey = { materialId: ctx.material.id, tool: "quiz" as const, optionsKey: key };

  if (followUp && action === "lookup") return aiJson({ questions: null, cached: false });
  if (!followUp && action !== "regenerate") {
    const saved = await deps.readCache(ctx.supabase, cacheKey, quizSchema);
    if (saved) {
      if (action === "generate") deps.record?.(ctx.userId, "generate");
      return aiJson({ questions: saved.questions, estimatedTopics: saved.estimatedTopics ?? undefined, cached: true });
    }
    if (action === "lookup") return aiJson({ questions: null, cached: false });
  }

  const release = claimInFlight(inFlightKey(ctx.userId, ctx.material.id, "quiz", followUp ? `${key}:follow-up` : key));
  let counted: Awaited<ReturnType<typeof claimCounted>>;
  try {
    counted = await deps.claimCounted(ctx, "quiz");
  } catch (err) {
    release();
    throw err;
  }
  return ndjsonResponse(
    request,
    async (send, signal) => {
      try {
        const result = await counted(signal, () =>
          deps.quiz({ ...ctx.tool, signal }, { count, types, excludeTopics, previousQuestions }, (question) => send({ type: "question", question })),
        );
        if (!followUp) await deps.writeCache(cacheKey, result, ctx.tool.provider);
        send({ type: "done", questions: result.questions, estimatedTopics: result.estimatedTopics ?? undefined, cached: false });
        deps.record?.(ctx.userId, "generate");
      } catch (err) {
        send(errorEvent(err, "quiz"));
      }
    },
    release,
  );
}
