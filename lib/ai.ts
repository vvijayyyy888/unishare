import { AiError, type AiErrorCode } from "./ai/errors";
import type { StudySummary } from "./ai/schemas";
import { DEFAULT_QUIZ_COUNT, DEFAULT_SUMMARY_STYLE, QUIZ_COUNTS, type QuizType, type SummaryStyle } from "./study-options";
import type { ChatMessage, Citation, GeneratedTool, QuizQuestion, ToolResultMap } from "./types";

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

/** POST JSON; a JSON error answer becomes AiError. */
async function request(path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new AiError("failed", "We couldn't reach the server. Check your connection and try again.");
  }
  if (!res.ok || !res.body) throw await errorFrom(res);
  return res;
}

/** A plain JSON answer (a saved result) rather than a stream. */
const isJson = (res: Response) => (res.headers.get("Content-Type") ?? "").includes("application/json");

/** Events of a streamed answer before its result (lib/ai/stream.ts, version 1). Unknown events are ignored. */
type StreamEvent =
  | { type: "start"; v: number }
  | { type: "progress"; stage: "reading" | "sections" | "writing" | "waiting"; message: string; done?: number; total?: number }
  | { type: "text"; text: string }
  | { type: "question"; question: QuizQuestion };

/**
 * Read a streamed answer line by line, passing each event on as soon as its line has arrived.
 * Resolves with the "done" event's result. An "error" event, or the stream ending or dropping
 * before "done", throws AiError: whatever was already passed on stays with the caller.
 */
async function readStream<T, E = StreamEvent>(res: Response, onEvent: (event: E) => void, stopped: string, signal?: AbortSignal): Promise<T> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    let chunk: ReadableStreamReadResult<string>;
    try {
      chunk = await reader.read();
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new AiError("failed", stopped);
    }
    if (chunk.done) break;
    buffer += chunk.value;
    let newline: number;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      const event = JSON.parse(line) as { type: string; message?: string; code?: AiErrorCode };
      if (event.type === "error") throw new AiError(event.code ?? "failed", event.message);
      if (event.type === "done") return event as T;
      onEvent(event as E);
    }
  }
  throw new AiError("failed", stopped);
}

/** What the summary route reports while it works: progress ("Reading section 2 of 5…") and each piece of the summary's JSON. */
export type SummaryStreamEvent = Extract<StreamEvent, { type: "start" | "progress" | "text" }>;

/**
 * The structured study summary of a material. A saved one comes back at once; a new one is
 * streamed: `onEvent` gets the progress and the summary's text as it is written (parse it with
 * lib/ai/partial-json), and the promise resolves with the finished, checked summary. "regenerate"
 * writes a new one instead of using the saved one. Aborting `signal` cancels it on the server too.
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
  const res = await request("/api/ai/summary", { materialId, action: options.action, style: options.style ?? DEFAULT_SUMMARY_STYLE }, options.signal);
  const result = isJson(res)
    ? ((await res.json()) as { summary: StudySummary; cached?: boolean })
    : await readStream<{ summary: StudySummary; cached?: boolean }>(
        res,
        (event) => {
          if (event.type !== "question") options.onEvent?.(event);
        },
        "The summary stopped before it was finished. Please try again.",
        options.signal,
      );
  return { summary: result.summary, cached: Boolean(result.cached) };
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
 * "lookup" returns the saved quiz for these options, or null, without an AI call;
 * so does "generate" when a saved quiz exists. A new quiz is streamed: `onQuestion`
 * gets each question as soon as it is written (for showing only: the finished quiz,
 * returned at the end, is the one to take).
 */
export async function generateQuiz(materialId: string, options: QuizOptions & { onQuestion?: (question: QuizQuestion) => void }): Promise<QuizResult | null> {
  type Answer = Omit<QuizResult, "questions"> & { questions: QuizQuestion[] | null };
  const res = await request(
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
  const data = isJson(res)
    ? ((await res.json()) as Answer)
    : await readStream<Answer>(
        res,
        (event) => {
          if (event.type === "question") options.onQuestion?.(event.question);
        },
        "The quiz stopped before it was finished. Please try again.",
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

/** The student's saved chat with the tutor about a material, oldest first. Signed out: an empty chat. */
export async function fetchTutorHistory(materialId: string, signal?: AbortSignal): Promise<ChatMessage[]> {
  let res: Response;
  try {
    res = await fetch(`/api/ai/tutor/history?materialId=${encodeURIComponent(materialId)}`, { cache: "no-store", signal });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new AiError("failed", "We couldn't reach the server to load your earlier chat.");
  }
  if (res.status === 401) return [];
  if (!res.ok) throw await errorFrom(res);
  const data = (await res.json().catch(() => null)) as { messages?: ChatMessage[] } | null;
  return (data?.messages ?? []).map(({ role, content, citations }) => ({ role, content, ...(citations?.length ? { citations } : {}) }));
}

/** New chat: delete the student's saved chat with the tutor about a material. Throws AiError. */
export async function clearTutorHistory(materialId: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`/api/ai/tutor/history?materialId=${encodeURIComponent(materialId)}`, { method: "DELETE" });
  } catch {
    throw new AiError("failed", "We couldn't reach the server. Check your connection and try again.");
  }
  if (!res.ok) throw await errorFrom(res);
}

/** Events of the tutor's answer before its end (lib/ai/tutor-service.ts). Unknown events are ignored. */
type TutorWireEvent = { type: "start"; v: number } | { type: "token"; text: string };

/**
 * Ask the tutor one question (the server keeps the chat, so only the question is sent). `onText` gets the
 * answer as it is written; the promise resolves with the follow-up suggestions once the answer is complete
 * (`saved`: it is in the chat history; `citations`: the pages it cites). `regenerate` answers `message` again, replacing the saved answer.
 * Aborting `signal` (Stop) cancels it on the server too. Throws AiError on failure.
 */
export async function askTutor(
  materialId: string,
  message: string,
  options: { regenerate?: boolean; signal?: AbortSignal; onText: (text: string) => void },
): Promise<{ suggestions: string[]; saved: boolean; citations: Citation[] }> {
  const res = await request("/api/ai/tutor", { materialId, message, regenerate: options.regenerate === true }, options.signal);
  const done = await readStream<{ suggestions?: string[]; saved?: boolean; citations?: Citation[] }, TutorWireEvent>(
    res,
    (event) => {
      if (event.type === "token") options.onText(event.text);
    },
    "The answer was cut off. Please try again.",
    options.signal,
  );
  return { suggestions: done.suggestions ?? [], saved: done.saved !== false, citations: done.citations ?? [] };
}
