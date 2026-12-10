"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { resetTimeLabel, useAiUsage } from "@/lib/ai-usage";
import type { MaterialType } from "@/lib/constants";
import { MAX_TUTOR_MESSAGE_CHARS } from "@/lib/tutor-limits";
import { conceptTerms, starterQuestions } from "@/lib/tutor-starters";
import { clearChat, getQuote, getSession, loadHistory, QUOTE_OVERHEAD_CHARS, regenerate, sendMessage, setQuote, stopAnswer, subscribe, subscribeQuotes, withQuote } from "@/lib/tutor-session";
import type { ChatMessage, Citation, MaterialFile } from "@/lib/types";
import ConfirmDialog from "./ConfirmDialog";
import Markdown from "./Markdown";

interface Props {
  materialId: string;
  materialTitle: string;
  materialType: MaterialType;
  /** The material's files, in the viewer's order. */
  files: MaterialFile[];
  /** Show a cited page in the viewer. */
  onCite: (file: number, page: number) => void;
}

const QUICK_ACTIONS = ["Explain simpler", "Give an example", "Quiz me", "Summarise this chat"];

export default function TutorChat({ materialId, materialTitle, materialType, files, onCite }: Props) {
  const session = useSyncExternalStore(
    useCallback((l: () => void) => subscribe(materialId, l), [materialId]),
    () => getSession(materialId),
    () => getSession(materialId),
  );
  const { messages, busy, waiting, history, historyError } = session;
  const loadingHistory = history === "idle" || history === "loading";

  const usage = useAiUsage();
  const pathname = usePathname();
  const signedOut = usage?.signedIn === false;
  const limitReached = usage?.remaining === 0;
  const blocked = signedOut || limitReached;

  const [draft, setDraft] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [confirmingNewChat, setConfirmingNewChat] = useState(false);
  // Full screen: the same chat laid over the page. Nothing is remounted, so the draft and the place are kept.
  const [expanded, setExpanded] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollBefore = useRef(0);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stickToBottom = useRef(true);

  // A passage quoted from the file viewer ("Ask the tutor"), attached to the next question.
  const quote = useSyncExternalStore(subscribeQuotes, () => getQuote(materialId), () => null);
  // One message is at most MAX_TUTOR_MESSAGE_CHARS long, the quoted passage included.
  const maxDraft = MAX_TUTOR_MESSAGE_CHARS - (quote ? quote.length + QUOTE_OVERHEAD_CHARS : 0);

  // The saved chat, once per page visit.
  useEffect(() => {
    void loadHistory(materialId);
  }, [materialId]);

  // The starter questions of an empty chat: by kind of material, and by Core concepts if they were already generated.
  const empty = messages.length === 0 && !busy;
  const [terms, setTerms] = useState<string[]>([]);
  useEffect(() => {
    if (!empty || loadingHistory) return;
    let current = true;
    void conceptTerms(materialId).then((found) => current && setTerms(found));
    return () => {
      current = false;
    };
  }, [materialId, empty, loadingHistory]);
  const starters = useMemo(() => starterQuestions(materialType, terms), [materialType, terms]);

  const send = (text: string) => {
    if ((!text.trim() && !quote) || busy || blocked) return;
    stickToBottom.current = true;
    setDraft("");
    void sendMessage(materialId, quote ? withQuote(quote, text) : text);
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

  // Follow the conversation unless the student has scrolled up to read. (An empty chat stays at its top.)
  useLayoutEffect(() => {
    const el = logRef.current;
    if (el && stickToBottom.current) el.scrollTop = messages.length ? el.scrollHeight : 0;
  }, [messages, waiting, loadingHistory, expanded]);

  // A page you leave is kept alive in the background (cacheComponents): come back to the normal view.
  useLayoutEffect(() => () => setExpanded(false), []);

  // Leaving full screen returns the page to where it was (on narrow screens it gets shorter meanwhile).
  const leaveFullScreen = useCallback(() => {
    flushSync(() => setExpanded(false));
    window.scrollTo(0, scrollBefore.current);
  }, []);
  const toggleFullScreen = () => {
    if (expanded) return leaveFullScreen();
    scrollBefore.current = window.scrollY;
    setExpanded(true);
  };
  // The viewer is behind a full-screen chat, so leave that first.
  const cite = (file: number, page: number) => {
    if (expanded) leaveFullScreen();
    onCite(file, page);
  };

  // While full screen: the rest of the page can't be clicked, tabbed to or scrolled, and Escape leaves.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!expanded || !root) return;
    const others: HTMLElement[] = [];
    for (let el: HTMLElement = root; el !== document.body && el.parentElement; el = el.parentElement) {
      for (const sibling of el.parentElement.children) {
        if (sibling !== el && sibling instanceof HTMLElement && !sibling.inert) {
          sibling.inert = true;
          others.push(sibling);
        }
      }
    }
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      // An open dialog (New chat) takes Escape first.
      if (e.key === "Escape" && !e.isComposing && !root.querySelector("dialog[open]")) leaveFullScreen();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = overflow;
      for (const el of others) el.inert = false;
    };
  }, [expanded, leaveFullScreen]);

  // Grow the input with its content, up to a limit.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [draft]);

  const last = messages.at(-1);
  const showSuggestions = !busy && last?.role === "assistant" && !last.failed && !last.stopped && last.suggestions?.length;
  // Regenerate: the last answer, once it is finished. After a stopped or failed answer it says "Try again".
  const canRegenerate = !busy && !blocked && last?.role === "assistant" && messages.length >= 2;
  const nearLimit = draft.length >= maxDraft * 0.8;

  return (
    <div
      ref={rootRef}
      role={expanded ? "dialog" : undefined}
      aria-modal={expanded || undefined}
      aria-label={expanded ? "AI Tutor, full screen" : undefined}
      // Full screen keeps a readable column (48rem) in the middle. In the study pane it fills the height.
      className={expanded ? "fixed inset-0 z-50 flex flex-col bg-background px-[max(1rem,calc(50%-24rem))] py-3" : "flex flex-col xl:min-h-0 xl:flex-1"}
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-sm text-muted" title={materialTitle}>
          Ask about <span className="font-medium text-foreground">{materialTitle}</span>
        </p>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setConfirmingNewChat(true)}
            disabled={messages.length === 0 || busy}
            title={busy ? "Stop the answer first" : "Delete this chat and start a new one"}
            className="btn-ghost whitespace-nowrap text-muted hover:text-foreground disabled:opacity-50"
          >
            New chat
          </button>
          <button
            type="button"
            onClick={toggleFullScreen}
            aria-label={expanded ? "Exit full screen" : "Full screen"}
            title={expanded ? "Exit full screen (Esc)" : "Full screen"}
            className="btn-ghost whitespace-nowrap text-muted hover:text-foreground"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d={expanded ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"} />
            </svg>
            <span className="hidden sm:inline">{expanded ? "Exit full screen" : "Full screen"}</span>
          </button>
        </div>
      </div>

      <div
        ref={logRef}
        role="log"
        aria-label="Conversation with your tutor"
        aria-busy={loadingHistory || undefined}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        // The conversation takes the height that's left (in the wide study pane and in full screen).
        // `relative` keeps the absolutely placed screen-reader labels inside this scroll area (without it they
        // stretch the whole page). On wide screens, reaching the end of the chat doesn't scroll the page.
        className={`relative flex flex-col gap-4 overflow-y-auto rounded-2xl border border-border bg-solid p-3 sm:p-5 xl:overscroll-contain ${
          expanded ? "min-h-0 flex-1" : "h-[min(62vh,34rem)] xl:h-auto xl:min-h-[12rem] xl:flex-1"
        }`}
      >
        {loadingHistory ? (
          <p role="status" className="m-auto text-sm text-muted">
            Loading your earlier chat…
          </p>
        ) : (
          <>
            {history === "error" && (
              <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border-l-4 border-danger-border bg-danger-soft px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">{historyError ?? "We couldn't load your earlier chat."}</span>
                <button type="button" onClick={() => void loadHistory(materialId, true)} className="btn-ghost px-3 py-1 text-xs">
                  Try again
                </button>
              </div>
            )}
            {empty && <EmptyState starters={starters} onPick={send} disabled={blocked} />}
            {messages.map((m, i) => (
              <Bubble key={i} message={m} streaming={busy && i === messages.length - 1 && m.role === "assistant"} files={files} onCite={cite} />
            ))}
            {waiting && <TypingIndicator />}
            {!busy && last?.role === "assistant" && (
              <div className="-mt-2 flex flex-wrap items-center gap-1 pl-10">
                {last.content.trim() && !last.failed && <CopyButton text={last.content} />}
                {canRegenerate && (
                  <button type="button" onClick={() => void regenerate(materialId)} className="btn-ghost px-2.5 py-1 text-xs text-muted hover:text-foreground">
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
                    </svg>
                    {last.failed || last.stopped ? "Try again" : "Regenerate"}
                  </button>
                )}
              </div>
            )}
            {showSuggestions && (
              <div className="flex flex-wrap gap-2 pl-10" aria-label="Suggested replies">
                {last!.suggestions!.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(s)}
                    disabled={blocked}
                    className="rounded-full border border-field-border bg-card px-3.5 py-1.5 text-left text-sm hover:bg-subtle disabled:opacity-50"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Pinned to the bottom of the screen (phones) or of the study panel (wide screens), so the
          question box is always in view, like a chat app. */}
      <div className={`sticky bottom-0 z-10 -mx-1 px-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] ${expanded ? "bg-background" : "bg-solid xl:bg-card"}`}>
      <div className="mt-3 flex flex-wrap gap-2" aria-label="Quick actions">
        {QUICK_ACTIONS.map((action) => (
          <button
            key={action}
            type="button"
            onClick={() => send(action)}
            disabled={busy || blocked}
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

      {limitReached && !signedOut && (
        <p role="status" className="mt-3 rounded-xl border-l-4 border-danger-border bg-danger-soft px-3 py-2 text-sm">
          You&apos;ve used all {usage?.limit} AI uses for today. They reset {resetTimeLabel(usage?.resetsAt)}. Your chat stays here.
        </p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) stopAnswer(materialId);
          else send(draft);
        }}
        className="mt-3 flex items-end gap-2 rounded-3xl border border-field-border bg-field p-1.5 pl-4 focus-within:border-focus focus-within:ring-2 focus-within:ring-focus"
      >
        <label htmlFor={`tutor-input-${materialId}`} className="sr-only">
          Message your tutor
        </label>
        <textarea
          id={`tutor-input-${materialId}`}
          ref={inputRef}
          rows={1}
          value={draft}
          maxLength={maxDraft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends; Shift+Enter adds a line. Ignore Enter while an IME is composing.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (!busy) send(draft);
            }
          }}
          placeholder={
            busy ? "Your tutor is answering…" : signedOut ? "Log in to ask the tutor" : limitReached ? "No AI uses left today" : quote ? "What would you like to know about it?" : "Ask a question…"
          }
          disabled={signedOut}
          aria-describedby={`tutor-hint-${materialId}`}
          className="max-h-40 min-h-10 flex-1 resize-none bg-transparent py-2 text-sm outline-none placeholder:text-placeholder disabled:cursor-not-allowed"
        />
        <VoiceInputButton
          onTranscript={(t) => setDraft((d) => (d ? `${d.trimEnd()} ${t}` : t).slice(0, maxDraft))}
          onError={setVoiceError}
          disabled={busy || blocked}
        />
        {busy ? (
          <button
            type="submit"
            aria-label="Stop answering"
            title="Stop answering"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-on-primary transition-colors hover:bg-primary-hover"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
              <rect x="6" y="6" width="12" height="12" rx="2.5" />
            </svg>
          </button>
        ) : (
          <button
            type="submit"
            disabled={blocked || (!draft.trim() && !quote)}
            aria-label="Send message"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-on-primary transition-colors hover:bg-primary-hover disabled:opacity-40"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 19V5m0 0-6 6m6-6 6 6" />
            </svg>
          </button>
        )}
      </form>
      {voiceError ? (
        <p role="alert" className="mt-2 text-xs font-medium text-danger">
          {voiceError}
        </p>
      ) : (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted">
          <p id={`tutor-hint-${materialId}`} className="sr-only">
            Enter to send · Shift+Enter for a new line
          </p>
          <p className="ml-auto flex items-center gap-3 tabular-nums">
            {nearLimit && (
              <span role="status" className={draft.length >= maxDraft ? "font-medium text-danger" : undefined}>
                {draft.length.toLocaleString("en-US")} / {maxDraft.toLocaleString("en-US")}
              </span>
            )}
            {signedOut ? (
              <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="font-medium text-foreground underline underline-offset-2">
                Log in to ask the tutor
              </Link>
            ) : (
              usage?.limit !== undefined && (
                <span title="AI uses are shared by all study tools and the tutor">
                  {usage.remaining} of {usage.limit} AI uses left today
                </span>
              )
            )}
          </p>
        </div>
      )}
      </div>

      {confirmingNewChat && (
        <ConfirmDialog
          title="Start a new chat?"
          confirmLabel="Delete and start over"
          busyLabel="Deleting…"
          tone="danger"
          onConfirm={async () => {
            await clearChat(materialId);
            setDraft("");
          }}
          onClose={() => {
            setConfirmingNewChat(false);
            inputRef.current?.focus();
          }}
        >
          This deletes your saved chat with the tutor about “{materialTitle}”. It can&apos;t be undone. Chats about your other materials are not affected.
        </ConfirmDialog>
      )}
    </div>
  );
}

/** An empty chat: what the tutor does, and a few questions to start with. */
function EmptyState({ starters, onPick, disabled }: { starters: string[]; onPick: (question: string) => void; disabled: boolean }) {
  return (
    <div className="m-auto flex w-full max-w-md flex-col items-center gap-3 py-2 text-center">
      <div>
        <p className="text-base font-semibold">What would you like to understand?</p>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          I look in your material first. If it isn&apos;t covered, I&apos;ll say so and help from general knowledge.
        </p>
      </div>
      <div className="flex w-full flex-col gap-2" aria-label="Suggested questions">
        {starters.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onPick(s)}
            disabled={disabled}
            className="rounded-2xl border border-field-border bg-card px-4 py-2 text-left text-sm hover:bg-subtle disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2_000);
  }

  return (
    <>
      <button type="button" onClick={copy} className="btn-ghost px-2.5 py-1 text-xs text-muted hover:text-foreground">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          {state === "copied" ? <path d="m5 12.5 4.5 4.5L19 7.5" /> : <><rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15" /></>}
        </svg>
        {state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : "Copy"}
      </button>
      <span role="status" className="sr-only">
        {state === "copied" ? "Answer copied to the clipboard" : state === "failed" ? "Couldn't copy the answer" : ""}
      </span>
    </>
  );
}

function Bubble({ message, streaming, files, onCite }: { message: ChatMessage; streaming: boolean; files: MaterialFile[]; onCite: Props["onCite"] }) {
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
        role={message.failed ? "alert" : undefined}
        // The tutor's answers use the whole width (they're long); the student's stay a bubble on the right.
        className={`select-text break-words rounded-3xl px-4 py-3 text-sm leading-relaxed ${
          isUser
            ? "max-w-[85%] rounded-br-md bg-primary text-on-primary sm:max-w-[75%]"
            : message.failed
              ? "min-w-0 rounded-bl-md border border-danger-border bg-danger-soft text-foreground"
              : "min-w-0 rounded-bl-md border border-border bg-card text-foreground"
        }`}
      >
        <span className="sr-only">{isUser ? "You said: " : "Tutor said: "}</span>
        {isUser ? <UserText content={message.content} /> : message.content ? <Markdown>{message.content}</Markdown> : null}
        {streaming && <span aria-hidden="true" className="ml-0.5 inline-block h-4 w-1.5 translate-y-0.5 animate-pulse rounded-sm bg-current" />}
        {!isUser && !!message.citations?.length && <Citations citations={message.citations} files={files} onCite={onCite} />}
        {message.stopped && <p className={`${message.content ? "mt-2" : ""} text-xs italic text-muted`}>You stopped this answer.</p>}
        {message.unsaved && <p className="mt-2 text-xs italic text-muted">This answer couldn&apos;t be saved to your chat history.</p>}
      </div>
    </div>
  );
}

/** The pages an answer cites. In a PDF each one opens the viewer there; otherwise it is only named. */
function Citations({ citations, files, onCite }: { citations: Citation[]; files: MaterialFile[]; onCite: Props["onCite"] }) {
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
      <span className="text-muted">From the material:</span>
      {citations.map((c) => {
        const index = c.fileId ? files.findIndex((f) => f.id === c.fileId) : 0;
        const name = c.file?.split("/").pop();
        const label = name ? `p. ${c.page} · ${name}` : `p. ${c.page}`;
        const key = `${c.fileId ?? ""}:${c.page}`;
        if (files[index]?.type !== "pdf") {
          return (
            <span key={key} className="max-w-full truncate rounded-full px-1 py-0.5 tabular-nums text-muted">
              {label}
            </span>
          );
        }
        return (
          <button
            key={key}
            type="button"
            onClick={() => onCite(index, c.page)}
            title={`Show page ${c.page}${name ? ` of ${name}` : ""}`}
            className="max-w-full truncate rounded-full border border-field-border px-2.5 py-0.5 font-semibold tabular-nums hover:bg-subtle"
          >
            {label}
          </button>
        );
      })}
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
