import { AiError, tutorOpening, tutorReply } from "./ai";
import type { ChatMessage } from "./types";

// In-memory tutor conversations, one per material. They survive switching
// tools and navigating between materials, and reset on a full page reload.
// Streaming writes here (not to component state), so a reply keeps arriving
// even if the tutor panel is closed mid-answer.

export interface TutorSession {
  messages: ChatMessage[];
  /** The tutor is answering (from send until the last word). */
  busy: boolean;
  /** Waiting for the first word of the answer: show the typing indicator. */
  waiting: boolean;
}

interface Context {
  materialText: string;
  materialTitle: string;
}

const sessions = new Map<string, TutorSession>();
const controllers = new Map<string, AbortController>();
const listeners = new Map<string, Set<() => void>>();

function set(id: string, next: TutorSession) {
  sessions.set(id, next);
  listeners.get(id)?.forEach((l) => l());
}

export function getSession(id: string, ctx: Context): TutorSession {
  let s = sessions.get(id);
  if (!s) {
    s = { messages: [tutorOpening(ctx.materialText, ctx.materialTitle)], busy: false, waiting: false };
    sessions.set(id, s);
  }
  return s;
}

export function subscribe(id: string, listener: () => void) {
  if (!listeners.has(id)) listeners.set(id, new Set());
  listeners.get(id)!.add(listener);
  return () => listeners.get(id)?.delete(listener);
}

export async function sendMessage(id: string, text: string, ctx: Context) {
  const content = text.trim();
  const start = getSession(id, ctx);
  if (!content || start.busy) return;

  const history = start.messages;
  const user: ChatMessage = { role: "user", content };
  const controller = new AbortController();
  controllers.set(id, controller);
  set(id, { messages: [...history, user], busy: true, waiting: true });

  let reply = "";
  try {
    // Failed replies are shown in the chat but not sent back to the model as history.
    const sent = history.filter((m) => !m.failed);
    for await (const event of tutorReply(id, sent, content, { signal: controller.signal })) {
      if (controller.signal.aborted) return;
      if (event.type === "token") {
        reply += event.text;
        set(id, { messages: [...history, user, { role: "assistant", content: reply }], busy: true, waiting: false });
      } else {
        set(id, {
          messages: [...history, user, { role: "assistant", content: reply, suggestions: event.suggestions, meta: event.meta }],
          busy: false,
          waiting: false,
        });
      }
    }
  } catch (err) {
    if (controller.signal.aborted) return;
    if (!(err instanceof AiError)) console.error("[tutor] reply failed", err);
    const problem = err instanceof AiError ? err.message : "Sorry, I couldn't answer that just now. Please try again.";
    set(id, {
      messages: [
        ...history,
        user,
        { role: "assistant", content: reply ? `${reply}\n\n*${problem}*` : problem, failed: true },
      ],
      busy: false,
      waiting: false,
    });
  } finally {
    if (controllers.get(id) === controller) controllers.delete(id);
  }
}

// ---- Quotes: text selected in the file viewer, attached to the next question ----

const quotes = new Map<string, string>();
const quoteListeners = new Set<() => void>();
export const MAX_QUOTE_CHARS = 1500;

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

/** Stop any reply in progress and start the conversation again. */
export function clearChat(id: string, ctx: Context) {
  controllers.get(id)?.abort();
  controllers.delete(id);
  set(id, { messages: [tutorOpening(ctx.materialText, ctx.materialTitle)], busy: false, waiting: false });
}
