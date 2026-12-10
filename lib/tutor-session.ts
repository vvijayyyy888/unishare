import { AiError, askTutor, clearTutorHistory, fetchTutorHistory } from "./ai";
import { refreshAiUsage } from "./ai-usage";
import type { ChatMessage } from "./types";

// In-memory tutor conversations, one per material. They survive switching tools and navigating between
// materials. The saved chat lives on the server (lib/ai/tutor-history.ts): it is loaded when the tutor is
// first opened, and a full page reload starts from it again. Streaming writes here (not to component state),
// so an answer keeps arriving even if the tutor panel is closed mid-answer.

export interface TutorSession {
  messages: ChatMessage[];
  /** The tutor is answering (from send until the last word, or Stop). */
  busy: boolean;
  /** Waiting for the first word of the answer: show the typing indicator. */
  waiting: boolean;
  /** The saved chat: not asked for yet, being loaded, here, or it couldn't be loaded. */
  history: "idle" | "loading" | "ready" | "error";
  historyError: string | null;
}

const sessions = new Map<string, TutorSession>();
/** The answer being written for a material (Stop aborts its controller). */
const runs = new Map<string, { controller: AbortController }>();
const listeners = new Map<string, Set<() => void>>();

function set(id: string, next: TutorSession) {
  sessions.set(id, next);
  listeners.get(id)?.forEach((l) => l());
}

export function getSession(id: string): TutorSession {
  let s = sessions.get(id);
  if (!s) {
    s = { messages: [], busy: false, waiting: false, history: "idle", historyError: null };
    sessions.set(id, s);
  }
  return s;
}

export function subscribe(id: string, listener: () => void) {
  if (!listeners.has(id)) listeners.set(id, new Set());
  listeners.get(id)!.add(listener);
  return () => listeners.get(id)?.delete(listener);
}

/** What to tell the student when an answer fails: the message of an AiError (specific and safe), never a raw error. */
function problemText(err: unknown): string {
  if (err instanceof AiError) return err.message;
  console.error("[tutor] answer failed", err);
  return "Sorry, I couldn't answer that just now. Please try again.";
}

/** The saved chat for this material, once per page visit (`again`: after a failed try). Never an AI call. */
export async function loadHistory(id: string, again = false) {
  const start = getSession(id);
  if (start.history === "loading" || start.busy) return;
  if (!again && start.history !== "idle") return;
  set(id, { ...start, history: "loading", historyError: null });
  try {
    const saved = await fetchTutorHistory(id);
    const now = getSession(id);
    // If the student already asked something while it loaded, that conversation is the one to keep.
    set(id, { ...now, messages: now.messages.length ? now.messages : saved, history: "ready", historyError: null });
  } catch (err) {
    set(id, { ...getSession(id), history: "error", historyError: err instanceof AiError ? err.message : "We couldn't load your earlier chat." });
  }
}

/**
 * Write the answer to the last message of `base` (the student's question). `regenerate` answers it again,
 * replacing the saved answer. Stop (stopAnswer) keeps what was written so far; a failure is shown as the answer.
 */
async function answer(id: string, base: ChatMessage[], regenerate: boolean) {
  const question = base[base.length - 1].content;
  const controller = new AbortController();
  const run = { controller };
  runs.set(id, run);
  const update = (messages: ChatMessage[], busy: boolean, waiting: boolean) => set(id, { ...getSession(id), messages, busy, waiting });
  update(base, true, true);

  let reply = "";
  try {
    const result = await askTutor(id, question, {
      regenerate,
      signal: controller.signal,
      onText: (text) => {
        reply += text;
        update([...base, { role: "assistant", content: reply }], true, false);
      },
    });
    const message: ChatMessage = { role: "assistant", content: reply.trimEnd(), suggestions: result.suggestions };
    if (result.citations.length) message.citations = result.citations;
    if (!result.saved) message.unsaved = true;
    update([...base, message], false, false);
  } catch (err) {
    if (controller.signal.aborted) {
      update([...base, { role: "assistant", content: reply.trimEnd(), stopped: true }], false, false);
    } else {
      const problem = problemText(err);
      update([...base, { role: "assistant", content: reply ? `${reply.trimEnd()}\n\n*${problem}*` : problem, failed: true }], false, false);
    }
  } finally {
    if (runs.get(id) === run) runs.delete(id);
    // The count of uses left changed (or, after Stop, is about to be given back).
    void refreshAiUsage();
    if (controller.signal.aborted) setTimeout(() => void refreshAiUsage(), 1_500);
  }
}

export async function sendMessage(id: string, text: string) {
  const content = text.trim();
  const start = getSession(id);
  if (!content || start.busy) return;
  await answer(id, [...start.messages, { role: "user", content }], false);
}

/** Answer the last question again (also "Try again" after a stopped or failed answer). */
export async function regenerate(id: string) {
  const start = getSession(id);
  if (start.busy) return;
  const lastUser = start.messages.map((m) => m.role).lastIndexOf("user");
  if (lastUser < 0) return;
  await answer(id, start.messages.slice(0, lastUser + 1), true);
}

/** Stop button: end the answer in progress (the server stops the AI and gives the use back). */
export function stopAnswer(id: string) {
  runs.get(id)?.controller.abort();
}

/** New chat: delete the saved chat on the server, then start an empty one. Throws AiError (shown in the confirmation). */
export async function clearChat(id: string) {
  if (runs.has(id)) throw new AiError("failed", "Stop the answer first, then start a new chat.");
  await clearTutorHistory(id);
  set(id, { messages: [], busy: false, waiting: false, history: "ready", historyError: null });
}

// ---- Quotes: text selected in the file viewer, attached to the next question ----

const quotes = new Map<string, string>();
const quoteListeners = new Set<() => void>();
/** Short enough that a quote and a question of a few lines fit in one message (MAX_TUTOR_MESSAGE_CHARS). */
export const MAX_QUOTE_CHARS = 1000;

export function setQuote(id: string, text: string) {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, MAX_QUOTE_CHARS);
  if (clean) quotes.set(id, clean);
  else quotes.delete(id);
  quoteListeners.forEach((l) => l());
}

export const getQuote = (id: string) => quotes.get(id) ?? null;

export function subscribeQuotes(listener: () => void) {
  quoteListeners.add(listener);
  return () => quoteListeners.delete(listener);
}

/** The message sent for a question about a quoted passage, as a Markdown block quote. */
export function withQuote(quote: string, question: string) {
  return `> ${quote}\n\n${question.trim() || "Can you explain this part?"}`;
}

/** What `withQuote` adds to the question's own length (so the box can keep the whole message within the limit). */
export const QUOTE_OVERHEAD_CHARS = 4;
