import { parse, tutorOpeningTurn } from "./ai-placeholder";
import { AiError, type AiErrorCode } from "./ai/errors";
import type { StudySummary } from "./ai/schemas";
import type { ChatMessage, GeneratedTool, QuizQuestion, ToolResultMap, TutorEvent } from "./types";

// Browser-side API for the study tools. Each call goes to a route under
// /api/ai/*, which checks the login and daily limit, reads the shared cache and
// calls the configured provider. Keys never reach the browser.

export { AiError };
export type { StudySummary };

export const DEFAULT_QUIZ_QUESTIONS = 12;
export const QUIZ_QUESTION_CHOICES = [10, 12, 15, 20] as const;

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new AiError("failed", "We couldn't reach the server. Check your connection and try again.");
  }
  if (!res.ok) throw await errorFrom(res);
  return res.json() as Promise<T>;
}

async function errorFrom(res: Response): Promise<AiError> {
  const data = (await res.json().catch(() => null)) as { error?: string; code?: AiErrorCode } | null;
  if (data?.code) return new AiError(data.code, data.error);
  if (res.status === 401) return new AiError("unauthenticated");
  if (res.status === 429) return new AiError("busy");
  return new AiError("failed");
}

/** The mind map or core concepts for a material. `fresh` asks for a new one instead of the saved one. */
export async function generate<T extends GeneratedTool>(
  tool: T,
  materialId: string,
  options: { fresh?: boolean } = {},
): Promise<ToolResultMap[T]> {
  const data = await post<Record<string, unknown>>(`/api/ai/${tool}`, { materialId, fresh: options.fresh ?? false });
  return data[tool] as ToolResultMap[T];
}

/** What the summary route reports while it works. */
export type SummaryStreamEvent =
  | { type: "progress"; stage: "reading" | "sections" | "writing" | "waiting"; message: string; done?: number; total?: number }
  | { type: "partial"; summary: Partial<StudySummary> }
  | { type: "done"; summary: StudySummary; cached: boolean };

/**
 * The structured study summary of a material, streamed: `onEvent` gets the
 * progress ("Reading section 2 of 5…") and the summary as it is written; the
 * promise resolves with the finished summary. `fresh` writes a new one instead
 * of using the saved one.
 */
export async function generateSummary(
  materialId: string,
  options: { fresh?: boolean; signal?: AbortSignal; onEvent?: (event: SummaryStreamEvent) => void } = {},
): Promise<StudySummary> {
  let res: Response;
  try {
    res = await fetch("/api/ai/summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ materialId, fresh: options.fresh ?? false }),
      signal: options.signal,
    });
  } catch (err) {
    if (options.signal?.aborted) throw err;
    throw new AiError("failed", "We couldn't reach the server. Check your connection and try again.");
  }
  if (!res.ok || !res.body) throw await errorFrom(res);

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let newline: number;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      const event = JSON.parse(line) as SummaryStreamEvent | { type: "error"; message: string; code: AiErrorCode };
      if (event.type === "error") throw new AiError(event.code, event.message);
      options.onEvent?.(event);
      if (event.type === "done") return event.summary;
    }
  }
  throw new AiError("failed", "The summary stopped before it was finished. Please try again.");
}

/** Start writing a new material's summary in the background (fire and forget). */
export function prefetchSummary(materialId: string) {
  void fetch("/api/ai/summary/prefetch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ materialId }),
    keepalive: true,
  }).catch(() => {});
}

export interface QuizOptions {
  /** Number of questions (default 12). */
  count?: number;
  /** Topics already tested this session; the new quiz should cover others. */
  excludeTopics?: string[];
  /** Earlier question texts; none may be repeated or rephrased. */
  previousQuestions?: string[];
}

export interface QuizResult {
  questions: QuizQuestion[];
  /** Rough number of distinct testable topics in the material, when known. */
  estimatedTopics?: number;
}

/** A quiz that avoids the topics and questions of earlier quizzes. */
export function generateQuiz(materialId: string, options: QuizOptions = {}): Promise<QuizResult> {
  return post<QuizResult>("/api/ai/quiz", {
    materialId,
    count: options.count ?? DEFAULT_QUIZ_QUESTIONS,
    excludeTopics: options.excludeTopics ?? [],
    previousQuestions: options.previousQuestions ?? [],
  });
}

/** The tutor's first message for a material: a greeting plus suggested questions. Made locally, no AI call. */
export function tutorOpening(materialText: string, materialTitle: string): ChatMessage {
  const turn = tutorOpeningTurn(parse(materialText), materialTitle);
  return { role: "assistant", content: turn.text, suggestions: turn.suggestions };
}

/**
 * Stream the tutor's reply to `userMessage`, given the conversation so far
 * (`history`, oldest first, not including `userMessage`). Yields text as it is
 * written, then the follow-up suggestions. Throws AiError on failure.
 */
export async function* tutorReply(
  materialId: string,
  history: ChatMessage[],
  userMessage: string,
  options: { signal?: AbortSignal } = {},
): AsyncGenerator<TutorEvent> {
  const messages = [...history, { role: "user", content: userMessage }].map(({ role, content }) => ({ role, content }));
  let res: Response;
  try {
    res = await fetch("/api/ai/tutor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ materialId, messages }),
      signal: options.signal,
    });
  } catch (err) {
    if (options.signal?.aborted) throw err;
    throw new AiError("failed", "We couldn't reach the server. Check your connection and try again.");
  }
  if (!res.ok || !res.body) throw await errorFrom(res);

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let newline: number;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      const event = JSON.parse(line) as
        | { type: "token"; text: string }
        | { type: "done"; suggestions: string[] }
        | { type: "error"; message: string; code: AiErrorCode };
      if (event.type === "error") throw new AiError(event.code, event.message);
      yield event;
    }
  }
}
