"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { QUIZ_QUESTION_CHOICES } from "@/lib/ai";
import type { QuizMode } from "@/lib/study-options";
import type { QuizQuestion } from "@/lib/types";

const LETTERS = ["A", "B", "C", "D", "E", "F"];

/** Choose how many questions to generate. */
export function QuizCountPicker({
  value,
  onChange,
  disabled,
  tone = "default",
}: {
  value: number;
  onChange: (count: number) => void;
  disabled?: boolean;
  /** "inverse" for use on the dark results card. */
  tone?: "default" | "inverse";
}) {
  const name = useId();
  const selected = tone === "inverse" ? "bg-on-primary text-primary" : "bg-primary text-on-primary";
  const idle =
    tone === "inverse"
      ? "border border-on-primary/40 text-on-primary hover:bg-on-primary/10"
      : "bg-secondary text-on-secondary hover:bg-secondary-hover";
  return (
    <fieldset className={`flex flex-wrap items-center gap-2 ${tone === "inverse" ? "justify-center" : ""}`} disabled={disabled}>
      <legend className="sr-only">Number of questions</legend>
      <span
        aria-hidden="true"
        className={`mr-1 basis-full text-sm sm:basis-auto ${tone === "inverse" ? "text-center text-on-primary-muted" : "text-muted"}`}
      >
        Questions:
      </span>
      {QUIZ_QUESTION_CHOICES.map((n) => (
        <label
          key={n}
          className={`cursor-pointer rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${
            tone === "inverse" ? "has-[:focus-visible]:outline-on-primary" : "has-[:focus-visible]:outline-focus"
          } ${value === n ? selected : idle} ${disabled ? "cursor-default opacity-60" : ""}`}
        >
          <input
            type="radio"
            name={name}
            value={n}
            checked={value === n}
            onChange={() => onChange(n)}
            className="sr-only"
          />
          {n}
          <span className="sr-only"> questions</span>
        </label>
      ))}
    </fieldset>
  );
}

function resultMessage(correct: number, total: number) {
  const pct = total ? correct / total : 0;
  if (pct === 1) return "Perfect score! You really know this material.";
  if (pct >= 0.8) return "Great work. Just a couple to review.";
  if (pct >= 0.5) return "Good effort. Read the explanations for the ones you missed, then try them again.";
  return "This topic needs another look. Review the explanations above, then try again. You've got this.";
}

export default function QuizView({
  questions,
  resultsExtra,
  mode = "practice",
}: {
  questions: QuizQuestion[];
  /** Extra controls shown at the bottom of the results card (e.g. "New quiz"). */
  resultsExtra?: ReactNode;
  /** "practice": right or wrong after each answer. "exam": everything is revealed at the end. */
  mode?: QuizMode;
}) {
  // Which questions are in the current round (all, or only the ones missed last time).
  const [savedRound, setRound] = useState(() => questions.map((_, i) => i));
  const [savedRoundNumber, setRoundNumber] = useState(1);
  const [savedAnswers, setAnswers] = useState<Record<number, number>>({});
  const resultsRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  // Reset when a new quiz arrives. The stored state only updates on the next
  // render, so this render must use the fresh values directly: the new quiz may
  // have fewer questions than the old round refers to.
  const [prevQuestions, setPrevQuestions] = useState(questions);
  const isNewQuiz = prevQuestions !== questions;
  if (isNewQuiz) {
    setPrevQuestions(questions);
    setRound(questions.map((_, i) => i));
    setRoundNumber(1);
    setAnswers({});
  }
  const round = isNewQuiz ? questions.map((_, i) => i) : savedRound;
  const roundNumber = isNewQuiz ? 1 : savedRoundNumber;
  const answers = isNewQuiz ? {} : savedAnswers;

  const answered = round.filter((i) => answers[i] !== undefined).length;
  const correct = round.filter((i) => answers[i] === questions[i].answerIndex).length;
  const wrong = round.filter((i) => answers[i] !== undefined && answers[i] !== questions[i].answerIndex);
  const finished = round.length > 0 && answered === round.length;

  // Move focus to the results when the round is complete.
  useEffect(() => {
    if (finished) resultsRef.current?.focus();
  }, [finished]);

  function startRound(indices: number[]) {
    setRound(indices);
    setRoundNumber((n) => n + 1);
    setAnswers({});
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  if (!questions.length) {
    return <p className="text-sm text-muted">There isn&apos;t enough text in this material to build a quiz.</p>;
  }

  return (
    <div ref={topRef} className="scroll-mt-24 space-y-5">
      <div
        className="sticky top-20 z-10 flex items-center justify-between gap-3 glass-float rounded-full border border-border px-5 py-2.5 text-sm font-semibold"
        role="status"
      >
        <span>
          {roundNumber > 1 && <span className="font-normal text-muted">Retry {roundNumber - 1} · </span>}
          {mode === "exam" && !finished ? "Exam mode" : `Score: ${correct} / ${answered}`}
        </span>
        <span className="font-normal text-muted">
          {answered} of {round.length} answered
        </span>
      </div>

      <ol className="space-y-5">
        {round.map((qi, position) => {
          const q = questions[qi];
          const chosen = answers[qi];
          const isAnswered = chosen !== undefined;
          // Exam mode keeps answers hidden until every question is answered.
          const revealed = isAnswered && (mode === "practice" || finished);
          const gotItRight = chosen === q.answerIndex;
          return (
            <li key={`${roundNumber}-${qi}`} className="rounded-2xl border border-border bg-solid p-5">
              <fieldset>
                <legend className="font-semibold leading-snug">
                  <span className="text-muted">{position + 1}.</span> {q.question}
                </legend>
                <p className="mt-1 text-xs uppercase tracking-wide text-muted">{q.difficulty}</p>
                <div className="mt-3 grid gap-2">
                  {q.options.map((opt, oi) => {
                    const isCorrect = oi === q.answerIndex;
                    const isChosen = oi === chosen;
                    let style = "border-field-border bg-field hover:bg-subtle";
                    if (revealed && isCorrect) style = "border-success-border bg-success-soft";
                    else if (revealed && isChosen) style = "border-danger-border bg-danger-soft";
                    else if (revealed) style = "border-border bg-field text-muted";
                    else if (isChosen) style = "border-foreground bg-subtle font-medium";
                    else if (isAnswered) style = "border-border bg-field text-muted";
                    return (
                      <button
                        key={oi}
                        type="button"
                        disabled={isAnswered}
                        aria-pressed={isChosen}
                        onClick={() => setAnswers((a) => ({ ...a, [qi]: oi }))}
                        className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-left text-sm transition disabled:cursor-default ${style}`}
                      >
                        <span className="mt-px font-bold">{LETTERS[oi]}</span>
                        <span className="flex-1">{opt}</span>
                        {revealed && isCorrect && (
                          <span className="font-bold text-success" aria-label="Correct answer">
                            ✓
                          </span>
                        )}
                        {revealed && isChosen && !isCorrect && (
                          <span className="font-bold text-danger" aria-label="Your answer, incorrect">
                            ✗
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                {revealed && (
                  <p
                    className={`mt-3 rounded-lg border-l-4 px-3 py-2 text-sm ${
                      gotItRight ? "border-success-border bg-success-soft" : "border-danger-border bg-danger-soft"
                    }`}
                  >
                    <strong className={gotItRight ? "text-success" : "text-danger"}>
                      {gotItRight ? "Correct! " : "Not quite. "}
                    </strong>
                    {q.explanation}
                  </p>
                )}
              </fieldset>
            </li>
          );
        })}
      </ol>

      {finished && (
        <div
          ref={resultsRef}
          tabIndex={-1}
          role="region"
          aria-label="Quiz results"
          className="rounded-3xl bg-primary p-6 text-center text-on-primary dark:border dark:border-border dark:bg-card sm:p-8"
        >
          <p className="text-sm font-medium uppercase tracking-wide text-on-primary-muted">
            {roundNumber > 1 ? "Retry results" : "Your results"}
          </p>
          <p className="mt-2 text-4xl font-semibold tracking-tight">
            {correct} / {round.length}
          </p>
          <p className="mt-1 text-sm text-on-primary-muted">{Math.round((correct / round.length) * 100)}% correct</p>
          <p className="mx-auto mt-4 max-w-md">{resultMessage(correct, round.length)}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => startRound(questions.map((_, i) => i))}
              className="rounded-full border border-on-primary/40 px-5 py-2.5 text-sm font-medium hover:bg-on-primary/10 focus-visible:outline-on-primary"
            >
              Retry
            </button>
            {wrong.length > 0 && (
              <button
                type="button"
                onClick={() => startRound(wrong)}
                className="rounded-full border border-on-primary/40 px-5 py-2.5 text-sm font-medium hover:bg-on-primary/10 focus-visible:outline-on-primary"
              >
                Retry wrong answers only ({wrong.length})
              </button>
            )}
          </div>
          {resultsExtra}
        </div>
      )}
    </div>
  );
}
