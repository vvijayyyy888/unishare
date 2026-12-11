import "server-only";
import { after } from "next/server";
import { z } from "zod";
import { recordActivity } from "../record-activity";
import { RETRIEVAL_MIN_CHARS } from "../tutor-limits";
import { AiError } from "./errors";
import { indexMaterial } from "./material-index";
import { indexStatus, retrieveExcerpts } from "./retrieval";
import { claimCounted, claimInFlight, inFlightKey, type AiRequestContext } from "./server";
import { errorEvent, ndjsonResponse } from "./stream";
import { MAX_TUTOR_MESSAGE_CHARS, TUTOR_CONTEXT_MESSAGES, tutorAnswer } from "./tutor";
import { loadTutorMessages, saveTutorExchange, type StoredMessage } from "./tutor-history";

/**
 * One question to the Tutor. There is no scope setting and no chat history in the request: the server reads
 * the saved chat itself (so a browser can't change what the tutor "said" earlier).
 *   regenerate  answer this question again, replacing the saved answer to it. If the last saved answer isn't
 *               an answer to this very question (a stopped or failed one was never saved), it is a normal question.
 * The length limit is checked in tutorResponse, for a message that says what to do; this bound only keeps
 * absurd bodies out.
 */
export const tutorBodySchema = z.object({
  materialId: z.string(),
  message: z.string().max(20_000),
  regenerate: z.boolean().optional(),
});
export type TutorBody = z.infer<typeof tutorBodySchema>;

/** What the tutor route uses from the rest of the app; tests pass fakes (tests/unit/ai). */
export interface TutorDeps {
  load: typeof loadTutorMessages;
  save: typeof saveTutorExchange;
  claimCounted: typeof claimCounted;
  answer: typeof tutorAnswer;
  /** For a long material: where its processing stands, and the parts of it that fit the question. */
  indexStatus: typeof indexStatus;
  retrieve: typeof retrieveExcerpts;
  /** Carry on processing a material that was left part of the way, once the response is sent. */
  resumeIndexing: (materialId: string) => void;
  /** Counts an answered question on the activity heatmap (lib/record-activity.ts). */
  record?: typeof recordActivity;
}

const APP: TutorDeps = {
  load: loadTutorMessages,
  save: saveTutorExchange,
  claimCounted,
  answer: tutorAnswer,
  indexStatus,
  retrieve: retrieveExcerpts,
  resumeIndexing: (materialId) => after(() => indexMaterial(materialId)),
  record: recordActivity,
};

export interface TutorPlan {
  /** What the model sees: at most TUTOR_CONTEXT_MESSAGES messages, ending with the student's question. */
  conversation: { role: "user" | "assistant"; content: string }[];
  /** The question to save with the answer; null when the question is already saved (Regenerate). */
  question: string | null;
  /** The saved answer the new one replaces (Regenerate). */
  replaceId?: number;
}

/** What to send the model and what to save, from the saved chat (oldest first, newest last) and the new question. */
export function planConversation(saved: StoredMessage[], question: string, regenerate: boolean): TutorPlan {
  const last = saved.at(-1);
  const before = saved.at(-2);
  if (regenerate && last?.role === "assistant" && before?.role === "user" && before.content === question) {
    return { conversation: saved.slice(0, -1).slice(-TUTOR_CONTEXT_MESSAGES), question: null, replaceId: last.id };
  }
  return { conversation: [...saved, { role: "user" as const, content: question }].slice(-TUTOR_CONTEXT_MESSAGES), question };
}

/**
 * The tutor route after its login and access checks (app/api/ai/tutor): one AI use per question, streamed
 * (lib/ai/stream.ts, the same approach as the summary and the quiz):
 *
 *   {"type":"start","v":1}                              at once
 *   {"type":"token","text":"…"}                         the answer as it is written
 *   {"type":"done","suggestions":[…],"saved":true}      the finished answer; `saved`: it is in the chat history;
 *                                                       "citations":[{"page":14}] when it cites pages
 *   {"type":"error","message":"…","code":"busy"}        it stopped; nothing is saved
 *
 * Problems found before the stream opens (a too long message, a second question while one is being answered,
 * the daily limit, the history not set up) are plain JSON errors. The question and its answer are saved only
 * when the answer is complete. Closing the stream (Stop) aborts the AI call, and the use is given back if no
 * answer was finished; other failures count, as for every study tool.
 *
 * A long material that has been processed (lib/ai/material-index.ts) is searched, and only the excerpts that
 * fit the question go to the model. Otherwise, and whenever searching fails, the model reads the material as
 * before. Searching is part of the same message: it takes no extra use.
 */
export async function tutorResponse(request: Request, ctx: AiRequestContext<TutorBody>, deps: TutorDeps = APP): Promise<Response> {
  const question = ctx.body.message.trim();
  if (!question) throw new AiError("invalid", "Type a question first.");
  if (question.length > MAX_TUTOR_MESSAGE_CHARS) {
    throw new AiError("invalid", `That message is too long. Please keep it under ${MAX_TUTOR_MESSAGE_CHARS.toLocaleString("en-US")} characters.`);
  }

  let release: () => void;
  try {
    release = claimInFlight(inFlightKey(ctx.userId, ctx.material.id, "tutor", "chat"));
  } catch {
    throw new AiError("duplicate", "Your tutor is still answering. Wait for it to finish, then ask again.");
  }

  let plan: TutorPlan;
  let counted: Awaited<ReturnType<typeof claimCounted>>;
  let status: Awaited<ReturnType<typeof indexStatus>> = null;
  try {
    const saved = await deps.load(ctx.supabase, ctx.userId, ctx.material.id, TUTOR_CONTEXT_MESSAGES + 1);
    plan = planConversation(saved, question, ctx.body.regenerate === true);
    const long = ctx.material.content.trim().length >= RETRIEVAL_MIN_CHARS;
    if (long) status = await deps.indexStatus(ctx.supabase, ctx.material.id);
    try {
      counted = await deps.claimCounted(ctx, "tutor");
    } catch (err) {
      if (err instanceof AiError && err.code === "daily_limit") {
        throw new AiError("daily_limit", "You've used all your AI uses for today. They reset at midnight UTC.");
      }
      throw err;
    }
  } catch (err) {
    release();
    throw err;
  }
  if (status === "pending") deps.resumeIndexing(ctx.material.id);

  return ndjsonResponse(
    request,
    async (send, signal) => {
      try {
        const result = await counted(signal, async () => {
          const excerpts = status === "ready" ? await deps.retrieve(ctx.supabase, ctx.material.id, plan.conversation, signal) : [];
          return deps.answer({ ...ctx.tool, signal }, plan.conversation, (text) => send({ type: "token", text }), excerpts);
        });
        const cited = result.citations.length ? { citations: result.citations } : {};
        let saved = true;
        try {
          await deps.save(ctx.supabase, ctx.userId, ctx.material.id, { question: plan.question, answer: result.text, replaceId: plan.replaceId, ...cited });
        } catch {
          // Already logged. The student has the answer; it just isn't in the history.
          saved = false;
        }
        send({ type: "done", suggestions: result.suggestions, saved, ...cited });
        deps.record?.(ctx.userId, "tutor");
      } catch (err) {
        send(errorEvent(err, "tutor"));
      }
    },
    release,
  );
}
