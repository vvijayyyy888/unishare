// Options of the study tools, shared by the tool tabs and the AI routes.
// No secrets here.

// ---- Summary ----

export const SUMMARY_FORMATS = [
  { id: "study", label: "Study guide", hint: "Every section explained, with key facts and exam questions." },
  { id: "exam", label: "Exam prep", hint: "Focused on what to memorise, likely questions and quick revision." },
] as const;
export type SummaryFormat = (typeof SUMMARY_FORMATS)[number]["id"];

export const SUMMARY_LENGTHS = [
  { id: "short", label: "Short" },
  { id: "standard", label: "Standard" },
  { id: "detailed", label: "Detailed" },
] as const;
export type SummaryLengthId = (typeof SUMMARY_LENGTHS)[number]["id"];

export interface SummaryStyle {
  format: SummaryFormat;
  length: SummaryLengthId;
  /** Explain everything in the simplest possible words. */
  easy: boolean;
}

export const DEFAULT_SUMMARY_STYLE: SummaryStyle = { format: "study", length: "standard", easy: false };

export const isDefaultSummaryStyle = (s: SummaryStyle) =>
  s.format === DEFAULT_SUMMARY_STYLE.format && s.length === DEFAULT_SUMMARY_STYLE.length && s.easy === DEFAULT_SUMMARY_STYLE.easy;

/** Identifies a combination of options (the server turns it into its versioned cache key). */
export const summaryStyleId = (s: SummaryStyle) => `${s.format}|${s.length}|${s.easy ? 1 : 0}`;

// ---- Quiz ----

export const QUIZ_COUNTS = [5, 10, 12, 15, 20] as const;
export const DEFAULT_QUIZ_COUNT = 12;

export const QUIZ_TYPES = [
  { id: "mcq", label: "Multiple choice" },
  { id: "truefalse", label: "True / false" },
  { id: "mixed", label: "Mixed" },
] as const;
export type QuizType = (typeof QUIZ_TYPES)[number]["id"];

export const QUIZ_MODES = [
  { id: "practice", label: "Practice", hint: "See if you're right after each question." },
  { id: "exam", label: "Exam", hint: "Answers and explanations are shown at the end." },
] as const;
export type QuizMode = (typeof QUIZ_MODES)[number]["id"];

export interface QuizSettings {
  count: number;
  types: QuizType;
  /** Only changes how the quiz is taken, not which questions are written. */
  mode: QuizMode;
}

export const DEFAULT_QUIZ_SETTINGS: QuizSettings = { count: DEFAULT_QUIZ_COUNT, types: "mcq", mode: "practice" };

/** The options that change the questions (mode doesn't). */
export const quizSettingsId = (s: Pick<QuizSettings, "count" | "types">) => `${s.count}|${s.types}`;
