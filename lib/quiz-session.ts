import type { QuizQuestion } from "./types";

// In-memory quiz history, one per material. Kept while the student switches
// tools or materials; cleared by a page refresh or "Start over".

export interface QuizSession {
  /** The quiz on screen, if any. */
  current: {
    questions: QuizQuestion[];
    number: number;
    requested: number;
    /** The options that produced it (count and question types). */
    optionsId: string;
    /** A saved quiz (no AI call was made for it). */
    saved: boolean;
  } | null;
  /** Quizzes generated since the session began or since "Start over". */
  generated: number;
  /** Topics tested so far (lower-cased for comparison, original kept for prompts). */
  coveredTopics: string[];
  /** Every question asked so far, so none is repeated. */
  askedQuestions: string[];
  /** The generator's estimate of how many topics the material has, if it gave one. */
  estimatedTopics?: number;
}

const EMPTY: QuizSession = { current: null, generated: 0, coveredTopics: [], askedQuestions: [] };
const sessions = new Map<string, QuizSession>();
const listeners = new Map<string, Set<() => void>>();

export function getQuizSession(id: string): QuizSession {
  return sessions.get(id) ?? EMPTY;
}

export function subscribeQuiz(id: string, listener: () => void) {
  if (!listeners.has(id)) listeners.set(id, new Set());
  listeners.get(id)!.add(listener);
  return () => listeners.get(id)?.delete(listener);
}

function set(id: string, next: QuizSession) {
  sessions.set(id, next);
  listeners.get(id)?.forEach((l) => l());
}

/** Record a newly generated quiz and add its topics/questions to the history. */
export function recordQuiz(
  id: string,
  questions: QuizQuestion[],
  requested: number,
  meta: { optionsId: string; saved: boolean; estimatedTopics?: number },
) {
  const s = getQuizSession(id);
  const { estimatedTopics } = meta;
  const seen = new Set(s.coveredTopics.map((t) => t.toLowerCase()));
  const newTopics = questions.map((q) => q.topic).filter((t) => {
    const key = t.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  set(id, {
    current: { questions, number: s.generated + 1, requested, optionsId: meta.optionsId, saved: meta.saved },
    generated: s.generated + 1,
    coveredTopics: [...s.coveredTopics, ...newTopics],
    askedQuestions: [...new Set([...s.askedQuestions, ...questions.map((q) => q.question)])],
    estimatedTopics: estimatedTopics ?? s.estimatedTopics,
  });
}

/** Forget which topics were covered (the quiz on screen stays). */
export function startOver(id: string) {
  const s = getQuizSession(id);
  set(id, { ...s, generated: 0, coveredTopics: [], askedQuestions: [] });
}
