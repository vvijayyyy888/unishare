"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { generateQuiz, type QuizResult } from "@/lib/ai";
import { getQuizSession, recordQuiz, startOver, subscribeQuiz } from "@/lib/quiz-session";
import {
  DEFAULT_QUIZ_SETTINGS,
  QUIZ_COUNTS,
  QUIZ_MODES,
  QUIZ_TYPES,
  quizSettingsId,
  type QuizSettings,
} from "@/lib/study-options";
import { cancelGeneration, lookupSaved, startGeneration, useToolRun, type Shown } from "@/lib/study-tools";
import GenerateBar, { Choice } from "./GenerateBar";
import QuizView, { QuizCountPicker } from "./QuizView";

/** The settings last chosen per material, kept while switching tabs. */
const chosenSettings = new Map<string, QuizSettings>();

const COUNT_OPTIONS = QUIZ_COUNTS.map((n) => ({ id: n, label: String(n) }));

/**
 * The quiz tab. Opens ready to generate with its options; shows a saved quiz
 * for those options when there is one (no AI call). Only Generate,
 * Regenerate and "New quiz on different concepts" call the AI.
 */
export default function QuizPanel({ materialId }: { materialId: string }) {
  const session = useSyncExternalStore(
    useCallback((l: () => void) => subscribeQuiz(materialId, l), [materialId]),
    () => getQuizSession(materialId),
    () => getQuizSession(materialId),
  );
  const run = useToolRun<QuizResult>(materialId, "quiz");
  const [settings, setSettingsState] = useState<QuizSettings>(() => chosenSettings.get(materialId) ?? DEFAULT_QUIZ_SETTINGS);
  const setSettings = (next: QuizSettings) => {
    chosenSettings.set(materialId, next);
    setSettingsState(next);
  };
  const [exhausted, setExhausted] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const { current, coveredTopics, askedQuestions, estimatedTopics } = session;
  const optionsId = quizSettingsId(settings);
  const busy = !!run.running;

  const show = (shown: Shown<QuizResult>, requested: number) =>
    recordQuiz(materialId, shown.result.questions, requested, {
      optionsId: shown.optionsId,
      saved: shown.saved,
      estimatedTopics: shown.result.estimatedTopics,
    });

  // A saved quiz for these options, if there is one: a database read, never an AI call.
  const { count, types } = settings;
  useEffect(() => {
    void lookupSaved<QuizResult>(
      materialId,
      "quiz",
      optionsId,
      (signal) => generateQuiz(materialId, { action: "lookup", count, types, signal }),
      (shown) =>
        recordQuiz(materialId, shown.result.questions, count, {
          optionsId: shown.optionsId,
          saved: true,
          estimatedTopics: shown.result.estimatedTopics,
        }),
    );
  }, [materialId, optionsId, count, types]);

  const action = !current ? "generate" : current.optionsId === optionsId ? "regenerate" : "changed";

  function scrollToQuiz() {
    requestAnimationFrame(() => {
      topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      topRef.current?.focus({ preventScroll: true });
    });
  }

  /** Generate / Regenerate / Generate with these settings (the shared, saved quiz for these options). */
  function generate() {
    setExhausted(null);
    setNotice(null);
    const regenerate = action === "regenerate";
    const requested = settings.count;
    void startGeneration<QuizResult>(materialId, "quiz", {
      optionsId,
      regenerate,
      run: async (signal) => {
        const result = await generateQuiz(materialId, { action: regenerate ? "regenerate" : "generate", count: requested, types: settings.types, signal });
        return { result: result?.questions.length ? result : null, cached: !!result?.cached };
      },
      onShow: (shown) => {
        show(shown, requested);
        scrollToQuiz();
      },
      onEmpty: () => setExhausted("There isn't enough text in this material to build a quiz."),
    });
  }

  /** A follow-up quiz on concepts not covered yet (personal, never saved). */
  function generateFollowUp() {
    setExhausted(null);
    setNotice(null);
    const requested = settings.count;
    void startGeneration<QuizResult>(materialId, "quiz", {
      optionsId,
      regenerate: false,
      remember: false,
      run: async (signal) => {
        const result = await generateQuiz(materialId, {
          action: "generate",
          count: requested,
          types: settings.types,
          excludeTopics: coveredTopics,
          previousQuestions: askedQuestions,
          signal,
        });
        return { result: result?.questions.length ? result : null, cached: false };
      },
      onShow: (shown) => {
        show(shown, requested);
        scrollToQuiz();
      },
      onEmpty: () => setExhausted("You've been quizzed on everything in this material. Start over to mix all the topics again."),
    });
  }

  function clearHistory() {
    startOver(materialId);
    setExhausted(null);
    setNotice("Topic history cleared. Your next quiz can use any concept again.");
  }

  const coverage =
    estimatedTopics && coveredTopics.length ? `${Math.min(coveredTopics.length, estimatedTopics)} of ~${estimatedTopics} topics covered` : null;

  const messages = (
    <>
      {run.notice && !busy && (
        <p role="status" className="text-sm text-muted">
          {run.notice}
        </p>
      )}
      {run.error && !busy && (
        <div role="alert" className="rounded-2xl border-l-4 border-danger-border bg-danger-soft px-4 py-3 text-left text-sm text-foreground">
          {run.error.message}
        </div>
      )}
      {exhausted && !busy && (
        <div role="status" className="rounded-2xl border-l-4 border-foreground bg-card px-4 py-3 text-left text-sm text-foreground">
          <p>{exhausted}</p>
          {coveredTopics.length > 0 && (
            <button type="button" onClick={clearHistory} className="btn-primary mt-2 px-4 py-1.5">
              Start over
            </button>
          )}
        </div>
      )}
    </>
  );

  return (
    <div className="space-y-4">
      <GenerateBar
        description="A quiz on this material with explanations for every answer. Choose the kind of questions, how many and how you want to take it."
        action={action}
        running={busy}
        runningLabel="Generating…"
        saved={!!current?.saved && current.optionsId === optionsId}
        checking={run.checking === optionsId}
        loginRequired={run.loginRequired}
        onGenerate={generate}
        onCancel={() => cancelGeneration(materialId, "quiz")}
      >
        <Choice legend="Question types" value={settings.types} options={QUIZ_TYPES} onChange={(t) => setSettings({ ...settings, types: t })} disabled={busy} />
        <Choice legend="Mode" value={settings.mode} options={QUIZ_MODES} onChange={(m) => setSettings({ ...settings, mode: m })} disabled={busy} />
        <p className="-mt-1 text-xs text-muted">{QUIZ_MODES.find((m) => m.id === settings.mode)?.hint}</p>
        <Choice legend="Questions" value={settings.count} options={COUNT_OPTIONS} onChange={(n) => setSettings({ ...settings, count: n })} disabled={busy} />
      </GenerateBar>

      {messages}

      {busy && !current && (
        <div className="flex items-center gap-3 rounded-2xl border border-border px-4 py-3 text-sm" role="status">
          <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-foreground/20 border-t-foreground" />
          Writing your questions…
        </div>
      )}

      {current && (
        <div aria-busy={busy} className={busy ? "space-y-4 opacity-60 transition-opacity" : "space-y-4 transition-opacity"}>
          <div
            ref={topRef}
            tabIndex={-1}
            className="flex scroll-mt-24 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-subtle px-4 py-3 outline-none"
          >
            <p className="text-sm">
              <span className="font-semibold">
                Quiz {current.number}
                {current.number > 1 && !current.saved ? " · New topics" : ""}
              </span>
              {coverage && <span className="text-muted"> · {coverage}</span>}
            </p>
            {coveredTopics.length > 0 && (
              <button type="button" onClick={clearHistory} disabled={busy} className="btn-ghost text-muted hover:text-foreground">
                Start over
              </button>
            )}
          </div>
          {notice && (
            <p role="status" className="text-sm text-muted">
              {notice}
            </p>
          )}
          {current.optionsId !== optionsId && (
            <p className="rounded-xl bg-subtle px-3 py-2 text-sm text-muted">
              This quiz was made with other settings. Use <span className="font-medium text-foreground">Generate with these settings</span> for your new
              choice.
            </p>
          )}
          {current.questions.length < current.requested && (
            <p className="text-sm text-muted">
              You&apos;ve covered most of this material, so there were only {current.questions.length} new questions left. Use{" "}
              <span className="font-medium text-foreground">Start over</span> to mix all the topics again.
            </p>
          )}

          <QuizView
            questions={current.questions}
            mode={settings.mode}
            resultsExtra={
              <div className="mt-6 space-y-4 border-t border-on-primary/20 pt-6">
                <p className="text-sm opacity-80">Ready for more? Get a fresh set of questions on topics you haven&apos;t been tested on (uses one AI use).</p>
                <div className="flex justify-center">
                  <QuizCountPicker value={settings.count} onChange={(n) => setSettings({ ...settings, count: n })} disabled={busy} tone="inverse" />
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={generateFollowUp}
                    disabled={busy}
                    aria-busy={busy}
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-on-primary px-6 py-3 text-sm font-semibold text-primary hover:opacity-90 focus-visible:outline-on-primary disabled:opacity-70"
                  >
                    {busy && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
                    {busy ? "Generating new questions…" : "New quiz on different concepts"}
                  </button>
                  {busy && (
                    <button
                      type="button"
                      onClick={() => cancelGeneration(materialId, "quiz")}
                      className="rounded-full border border-on-primary/40 px-5 py-3 text-sm font-medium hover:bg-on-primary/10 focus-visible:outline-on-primary"
                    >
                      Cancel
                    </button>
                  )}
                </div>
                {messages}
              </div>
            }
          />
        </div>
      )}
    </div>
  );
}
