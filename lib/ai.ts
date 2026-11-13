import { parse, tutorOpeningTurn } from "./ai-placeholder";
import { AiError, type AiErrorCode } from "./ai/errors";
import type { StudySummary } from "./ai/schemas";
import { DEFAULT_QUIZ_COUNT, DEFAULT_SUMMARY_STYLE, QUIZ_COUNTS, type QuizType, type SummaryStyle } from "./study-options";
import type { ChatMessage, GeneratedTool, QuizQuestion, ToolResultMap, TutorEvent } from "./types";

// Browser-side API for the study tools. Each call goes to a route under
// /api/ai/*, which checks the login and daily limit, reads the shared cache and
// calls the configured provider. Keys never reach the browser.

export { AiError };
export type { StudySummary };

export const DEFAULT_QUIZ_QUESTIONS = DEFAULT_QUIZ_COUNT;
export const QUIZ_QUESTION_CHOICES = QUIZ_COUNTS;

/**
 * What a study-tool request asks for. Only "generate" and "regenerate" can call
 * the AI; "lookup" only reads a saved result (never counts against the limit).
 */
export type AiAction = "lookup" | "generate" | "regenerate";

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

/**
 * The mind map or core concepts for a material. "lookup" returns the saved one
 * or null without calling the AI; "generate" returns the saved one or a new
 * one; "regenerate" always makes a new one.
 */
export async function generate<T extends GeneratedTool>(
  tool: T,
  materialId: string,
  options: { action: AiAction; signal?: AbortSignal },
): Promise<{ result: ToolResultMap[T] | null; cached: boolean }> {
  const data = await post<Record<string, unknown>>(`/api/ai/${tool}`, { materialId, action: options.action }, options.signal);
  return { result: (data[tool] ?? null) as ToolResultMap[T] | null, cached: Boolean(data.cached) };
}

/** The saved summary for these options, or null. Never calls the AI. */
export async function lookupSummary(materialId: string, style: SummaryStyle, signal?: AbortSignal): Promise<StudySummary | null> {
  const data = await post<{ summary: StudySummary | null }>("/api/ai/summary", { materialId, action: "lookup", style }, signal);
  return data.summary;
}

/** What the summary route reports while it works. */
export type SummaryStreamEvent =
  | { type: "progress"; stage: "reading" | "sections" | "writing" | "waiting"; message: string; done?: number; total?: number }
  | { type: "partial"; summary: Partial<StudySummary> }
  | { type: "done"; summary: StudySummary; cached: boolean };

/**
 * The structured study summary of a material, streamed: `onEvent` gets the
 * progress ("Reading section 2 of 5…") and the summary as it is written; the
 * promise resolves with the finished summary. "regenerate" writes a new one
 * instead of using the saved one. Aborting `signal` cancels it on the server too.
 */
export async function generateSummary(
  materialId: string,
  options: {
    action: Exclude<AiAction, "lookup">;
    style?: SummaryStyle;
    signal?: AbortSignal;
    onEvent?: (event: SummaryStreamEvent) => void;
  },
): Promise<{ summary: StudySummary; cached: boolean }> {
  let res: Response;
  try {
    res = await fetch("/api/ai/summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ materialId, action: options.action, style: options.style ?? DEFAULT_SUMMARY_STYLE }),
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
      if (event.type === "done") return { summary: event.summary, cached: event.cached };
    }
  }
  throw new AiError("failed", "The summary stopped before it was finished. Please try again.");
}

export interface QuizOptions {
  action: AiAction;
  /** Number of questions (default 12). */
  count?: number;
  /** Multiple choice, true/false or a mix (default multiple choice). */
  types?: QuizType;
  signal?: AbortSignal;
  /** Topics already tested this session; the new quiz should cover others. */
  excludeTopics?: string[];
  /** Earlier question texts; none may be repeated or rephrased. */
  previousQuestions?: string[];
}

export interface QuizResult {
  questions: QuizQuestion[];
  /** Rough number of distinct testable topics in the material, when known. */
  estimatedTopics?: number;
  /** True when this is a saved quiz (no AI call was made). */
  cached?: boolean;
}

/**
 * A quiz. With earlier topics and questions it avoids them (never saved).
 * "lookup" returns the saved quiz for these options, or null, without an AI call.
 */
export async function generateQuiz(materialId: string, options: QuizOptions): Promise<QuizResult | null> {
  const data = await post<Omit<QuizResult, "questions"> & { questions: QuizQuestion[] | null }>(
    "/api/ai/quiz",
    {
      materialId,
      action: options.action,
      count: options.count ?? DEFAULT_QUIZ_QUESTIONS,
      types: options.types ?? "mcq",
      excludeTopics: options.excludeTopics ?? [],
      previousQuestions: options.previousQuestions ?? [],
    },
    options.signal,
  );
  return data.questions ? { questions: data.questions, estimatedTopics: data.estimatedTopics, cached: data.cached } : null;
}

export interface AiUsage {
  signedIn: boolean;
  limit?: number;
  used?: number;
  remaining?: number;
  /** ISO time the uses reset (midnight UTC). */
  resetsAt?: string;
}

/** AI uses left today. Reads the count; never calls the AI. */
export async function fetchAiUsage(): Promise<AiUsage | null> {
  try {
    const res = await fetch("/api/ai/usage", { cache: "no-store" });
    return res.ok ? ((await res.json()) as AiUsage) : null;
  } catch {
    return null;
  }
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
