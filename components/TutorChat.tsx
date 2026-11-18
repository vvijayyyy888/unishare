"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { clearChat, getQuote, getSession, sendMessage, setQuote, subscribe, subscribeQuotes, withQuote } from "@/lib/tutor-session";
import type { ChatMessage } from "@/lib/types";
import Markdown from "./Markdown";

interface Props {
  materialId: string;
  materialTitle: string;
  materialText: string;
}

const QUICK_ACTIONS = ["Explain simpler", "Give an example", "Quiz me", "Summarise this chat"];

export default function TutorChat({ materialId, materialTitle, materialText }: Props) {
  const ctx = { materialText, materialTitle };
  const session = useSyncExternalStore(
    useCallback((l: () => void) => subscribe(materialId, l), [materialId]),
    () => getSession(materialId, ctx),
    () => getSession(materialId, ctx),
  );
  const { messages, busy, waiting } = session;

  const [draft, setDraft] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stickToBottom = useRef(true);

  // A passage quoted from the file viewer ("Ask the tutor"), attached to the next question.
  const quote = useSyncExternalStore(subscribeQuotes, () => getQuote(materialId), () => null);

  const send = (text: string) => {
    if ((!text.trim() && !quote) || busy) return;
    stickToBottom.current = true;
    setDraft("");
    sendMessage(materialId, quote ? withQuote(quote, text) : text, ctx);
    if (quote) setQuote(materialId, "");
    inputRef.current?.focus();
  };

  // A new quote arrived: put the cursor in the question box.
  useEffect(() => {
    if (quote) inputRef.current?.focus();
  }, [quote]);

  // Opening the tutor on a computer: the cursor goes straight into the question box, ready to type.
  // (Not on touch screens, where it would pop the keyboard up.)
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus({ preventScroll: true });
  }, []);

  // Follow the conversation unless the student has scrolled up to read.
  useLayoutEffect(() => {
    const el = logRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages, waiting]);

  // Grow the input with its content, up to a limit.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [draft]);

  const last = messages.at(-1);
  const showSuggestions = !busy && last?.role === "assistant" && !last.failed && last.suggestions?.length;

  return (
    <div className="flex flex-col">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="min-w-0 text-sm text-muted">
          Ask about <span className="font-medium text-foreground">{materialTitle}</span>
        </p>
        <button
          type="button"
          onClick={() => {
            clearChat(materialId, ctx);
            setDraft("");
          }}
          disabled={messages.length <= 1 && !busy}
          className="btn-ghost shrink-0 whitespace-nowrap text-muted hover:text-foreground disabled:opacity-50"
        >
          Clear chat
        </button>
      </div>

      <div
        ref={logRef}
        role="log"
        aria-label="Conversation with your tutor"
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        // On wide screens the study panel has a fixed height: size the conversation so the question box fits under it.
        className="flex h-[min(62vh,34rem)] flex-col gap-4 overflow-y-auto rounded-2xl border border-border bg-background p-3 sm:p-5 xl:h-[max(14rem,calc(100dvh-34rem))]"
      >
        {messages.map((m, i) => (
          <Bubble key={i} message={m} streaming={busy && i === messages.length - 1 && m.role === "assistant"} />
        ))}
        {waiting && <TypingIndicator />}
        {showSuggestions && (
          <div className="flex flex-wrap gap-2 pl-10" aria-label="Suggested replies">
            {last!.suggestions!.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => send(s)}
                className="rounded-full border border-field-border bg-card px-3.5 py-1.5 text-left text-sm hover:bg-subtle"
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Pinned to the bottom of the screen (phones) or of the study panel (wide screens), so the
          question box is always in view, like a chat app. */}
      <div className="sticky bottom-0 z-10 -mx-1 bg-background px-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] xl:bg-card">
      <div className="mt-3 flex flex-wrap gap-2" aria-label="Quick actions">
        {QUICK_ACTIONS.map((action) => (
          <button
            key={action}
            type="button"
            onClick={() => send(action)}
            disabled={busy}
            className="btn-secondary px-3.5 py-1.5 text-xs sm:text-sm"
          >
            {action}
          </button>
        ))}
      </div>

      {quote && (
        <div className="mt-3 flex items-start gap-3 rounded-2xl border border-border bg-subtle px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Asking about this passage</p>
            <blockquote className="mt-1 line-clamp-3 border-l-2 border-foreground/40 pl-3 text-sm italic">{quote}</blockquote>
          </div>
          <button
            type="button"
            onClick={() => setQuote(materialId, "")}
            aria-label="Remove the quoted passage"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted hover:bg-card hover:text-foreground"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
        className="mt-3 flex items-end gap-2 rounded-3xl border border-field-border bg-field p-1.5 pl-4 focus-within:border-foreground focus-within:ring-2 focus-within:ring-foreground/15"
      >
        <label htmlFor={`tutor-input-${materialId}`} className="sr-only">
          Message your tutor
        </label>
        <textarea
          id={`tutor-input-${materialId}`}
          ref={inputRef}
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends; Shift+Enter adds a line. Ignore Enter while an IME is composing.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(draft);
            }
          }}
          placeholder={busy ? "Your tutor is answering…" : quote ? "What would you like to know about it?" : "Ask a question…"}
          aria-describedby={`tutor-hint-${materialId}`}
          className="max-h-40 min-h-10 flex-1 resize-none bg-transparent py-2 text-sm outline-none placeholder:text-placeholder"
        />
        <VoiceInputButton
          onTranscript={(t) => setDraft((d) => (d ? `${d.trimEnd()} ${t}` : t))}
          onError={setVoiceError}
          disabled={busy}
        />
        <button
          type="submit"
          disabled={busy || (!draft.trim() && !quote)}
          aria-label="Send message"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-on-primary transition-colors hover:bg-primary-hover disabled:opacity-40"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 19V5m0 0-6 6m6-6 6 6" />
          </svg>
        </button>
      </form>
      {voiceError ? (
        <p role="alert" className="mt-2 text-xs font-medium text-danger">
          {voiceError}
        </p>
      ) : (
        <p id={`tutor-hint-${materialId}`} className="mt-2 hidden text-xs text-muted sm:block">
          Type any question about this material · Enter to send · Shift+Enter for a new line
        </p>
      )}
      </div>
    </div>
  );
}

function Bubble({ message, streaming }: { message: ChatMessage; streaming: boolean }) {
  const isUser = message.role === "user";
  return (
    <div className={`flex items-end gap-2 ${isUser ? "justify-end" : "justify-start"}`}>
      {!isUser && (
        <span aria-hidden="true" className="mb-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-on-primary">
          T
        </span>
      )}
      <div
        aria-busy={streaming || undefined}
        className={`max-w-[85%] break-words rounded-3xl px-4 py-3 text-sm leading-relaxed sm:max-w-[75%] ${
          isUser
            ? "rounded-br-md bg-primary text-on-primary"
            : "rounded-bl-md border border-border bg-card text-foreground"
        }`}
      >
        <span className="sr-only">{isUser ? "You said: " : "Tutor said: "}</span>
        {isUser ? <UserText content={message.content} /> : <Markdown>{message.content}</Markdown>}
        {streaming && <span aria-hidden="true" className="ml-0.5 inline-block h-4 w-1.5 translate-y-0.5 animate-pulse rounded-sm bg-current" />}
      </div>
    </div>
  );
}

/** The student's message; a leading "> " quote (from "Ask the tutor") is shown as a quote block. */
function UserText({ content }: { content: string }) {
  const match = content.match(/^> (.+)\n\n([\s\S]*)$/);
  if (!match) return <p className="whitespace-pre-wrap">{content}</p>;
  return (
    <>
      <blockquote className="mb-2 line-clamp-4 border-l-2 border-current/50 pl-3 text-[0.8rem] italic opacity-80">{match[1]}</blockquote>
      <p className="whitespace-pre-wrap">{match[2]}</p>
    </>
  );
}

function TypingIndicator() {
  return (
    <div className="flex items-end gap-2" role="status" aria-label="Tutor is typing">
      <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-on-primary">
        T
      </span>
      <div className="flex gap-1 rounded-3xl rounded-bl-md border border-border bg-card px-4 py-3.5">
        {[0, 150, 300].map((d) => (
          <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${d}ms` }} />
        ))}
      </div>
    </div>
  );
}

// ---- Voice input (Web Speech API) ----

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> ; resultIndex: number }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getRecognition(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const noopSubscribe = () => () => {};

function VoiceInputButton({
  onTranscript,
  onError,
  disabled,
}: {
  onTranscript: (text: string) => void;
  onError: (message: string | null) => void;
  disabled: boolean;
}) {
  // Checked on the client only, so server and first client render agree (hidden).
  const supported = useSyncExternalStore(noopSubscribe, () => getRecognition() !== null, () => false);
  const [listening, setListening] = useState(false);
  const recognition = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => () => recognition.current?.stop(), []);

  if (!supported) return null;

  function toggle() {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const Ctor = getRecognition();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = navigator.language || "en-US";
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (e) => {
      const text = Array.from(e.results)
        .slice(e.resultIndex)
        .filter((r) => r.isFinal)
        .map((r) => r[0].transcript)
        .join(" ")
        .trim();
      if (text) onTranscript(text);
    };
    rec.onerror = (e) => {
      onError(
        e.error === "not-allowed" || e.error === "service-not-allowed"
          ? "Microphone access is blocked. Allow it in your browser's site settings to use voice input."
          : e.error === "no-speech"
            ? "Didn't hear anything. Try again and speak after clicking the microphone."
            : "Voice input stopped unexpectedly. Please try again.",
      );
    };
    rec.onend = () => setListening(false);
    recognition.current = rec;
    onError(null);
    setListening(true);
    rec.start();
  }

  return (
    <>
      <button
        type="button"
        onClick={toggle}
        disabled={disabled && !listening}
        aria-pressed={listening}
        aria-label={listening ? "Stop voice input" : "Speak your question"}
        title={listening ? "Listening… click to stop" : "Speak your question"}
        className={`relative grid h-10 w-10 shrink-0 place-items-center rounded-full transition-colors disabled:opacity-40 ${
          listening ? "bg-danger-soft text-danger" : "text-muted hover:bg-subtle hover:text-foreground"
        }`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
        </svg>
        {listening && <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-2 w-2 animate-pulse rounded-full bg-danger" />}
      </button>
    </>
  );
}
