"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { AiError, DEFAULT_QUIZ_QUESTIONS, generateQuiz, type QuizOptions, type QuizResult } from "@/lib/ai";
import { getQuizSession, recordQuiz, startOver, subscribeQuiz } from "@/lib/quiz-session";
import QuizView, { QuizCountPicker } from "./QuizView";

interface Props {
  materialId: string;
  /** Override the generator (used to preview error states). */
  generator?: (materialId: string, options: QuizOptions) => Promise<QuizResult>;
}

type Failure = { kind: "login" | "failed" | "exhausted"; message: string };

export default function QuizPanel({ materialId, generator = generateQuiz }: Props) {
  const session = useSyncExternalStore(
    useCallback((l: () => void) => subscribeQuiz(materialId, l), [materialId]),
    () => getQuizSession(materialId),
    () => getQuizSession(materialId),
  );
  const pathname = usePathname();
  const [count, setCount] = useState(session.current?.requested ?? DEFAULT_QUIZ_QUESTIONS);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const { current, coveredTopics, askedQuestions, estimatedTopics } = session;

  async function generate() {
    setBusy(true);
    setFailure(null);
    setNotice(null);
    try {
      const result = await generator(materialId, {
        count,
        excludeTopics: coveredTopics,
        previousQuestions: askedQuestions,
      });
      if (!result.questions.length) {
        // Every question this material allows has been asked: say so, don't pretend it failed.
        setFailure(
          askedQuestions.length
            ? { kind: "exhausted", message: "You've been quizzed on everything in this material. Start over to mix all the topics again." }
            : { kind: "failed", message: "There isn't enough text in this material to build a quiz." },
        );
        return;
      }
      recordQuiz(materialId, result.questions, count, result.estimatedTopics);
      requestAnimationFrame(() => {
        topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        topRef.current?.focus({ preventScroll: true });
      });
    } catch (err) {
      setFailure(
        err instanceof AiError && err.code === "unauthenticated"
          ? { kind: "login", message: "Log in to generate a quiz. Any results you have are still here." }
          : {
              kind: "failed",
              message: err instanceof AiError ? err.message : "We couldn't generate a quiz just now. Please try again.",
            },
      );
    } finally {
      setBusy(false);
    }
  }

  const coverage =
    estimatedTopics && coveredTopics.length
      ? `${Math.min(coveredTopics.length, estimatedTopics)} of ~${estimatedTopics} topics covered`
      : null;

  function clearHistory() {
    startOver(materialId);
    setFailure(null);
    setNotice("Topic history cleared. Your next quiz can use any concept again.");
  }

  const errorBox = failure && (
    <div
      role={failure.kind === "exhausted" ? "status" : "alert"}
      className={`rounded-2xl border-l-4 px-4 py-3 text-left text-sm text-foreground ${
        failure.kind === "exhausted" ? "border-foreground bg-card" : "border-danger-border bg-danger-soft"
      }`}
    >
      <p>{failure.message}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {failure.kind === "login" && (
          <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="btn-primary px-4 py-1.5">
            Log in
          </Link>
        )}
        {failure.kind === "exhausted" ? (
          <button type="button" onClick={clearHistory} className="btn-primary px-4 py-1.5">
            Start over
          </button>
        ) : (
          <button type="button" onClick={generate} disabled={busy} className="btn-secondary px-4 py-1.5">
            Retry
          </button>
        )}
      </div>
    </div>
  );

  // Before the first quiz: choose a size and generate.
  if (!current) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-subtle px-4 py-3">
          <QuizCountPicker value={count} onChange={setCount} disabled={busy} />
          <button type="button" onClick={generate} disabled={busy} aria-busy={busy} className="btn-primary py-2">
            {busy && <Spinner />}
            {busy ? "Generating…" : coveredTopics.length ? "New quiz on different concepts" : "Generate quiz"}
          </button>
        </div>
        {errorBox}
        {!busy && !failure && (
          <p className="py-6 text-center text-sm text-muted">Choose how many questions you want, then generate your quiz.</p>
        )}
      </div>
    );
  }

  const label = `Quiz ${current.number}${current.number > 1 ? " · New topics" : ""}`;

  return (
    <div className="space-y-4">
      <div
        ref={topRef}
        tabIndex={-1}
        className="flex scroll-mt-24 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-subtle px-4 py-3 outline-none"
      >
        <p className="text-sm">
          <span className="font-semibold">{label}</span>
          {coverage && <span className="text-muted"> · {coverage}</span>}
        </p>
        {coveredTopics.length > 0 && (
          <button
            type="button"
            onClick={clearHistory}
            disabled={busy}
            className="btn-ghost text-muted hover:text-foreground"
          >
            Start over
          </button>
        )}
      </div>
      {notice && (
        <p role="status" className="text-sm text-muted">
          {notice}
        </p>
      )}

      {current.questions.length < current.requested && (
        <p className="text-sm text-muted">
          You&apos;ve covered most of this material, so there were only {current.questions.length} new questions left.
          Use <span className="font-medium text-foreground">Start over</span> to mix all the topics again.
        </p>
      )}

      <QuizView
        questions={current.questions}
        resultsExtra={
          <div className="mt-6 space-y-4 border-t border-on-primary/20 pt-6">
            <p className="text-sm opacity-80">Ready for more? Get a fresh set of questions on topics you haven&apos;t been tested on.</p>
            <div className="flex justify-center">
              <QuizCountPicker value={count} onChange={setCount} disabled={busy} tone="inverse" />
            </div>
            <button
              type="button"
              onClick={generate}
              disabled={busy}
              aria-busy={busy}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-on-primary px-6 py-3 text-sm font-semibold text-primary hover:opacity-90 focus-visible:outline-on-primary disabled:opacity-70"
            >
              {busy && <Spinner />}
              {busy ? "Generating new questions…" : "New quiz on different concepts"}
            </button>
            {errorBox}
          </div>
        }
      />
    </div>
  );
}

function Spinner() {
  return <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />;
}
