// Feedback (Settings → Feedback): categories, limits and the check used by the form and by
// /api/feedback. The database enforces the same rules (add_settings_feedback.sql) and the
// daily limit. Shared by the browser and the server.

export const FEEDBACK_CATEGORIES = [
  { id: "bug", label: "Bug" },
  { id: "idea", label: "Idea" },
  { id: "content", label: "Content problem" },
  { id: "other", label: "Other" },
] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number]["id"];

export const FEEDBACK_MIN = 10;
export const FEEDBACK_MAX = 2000;
/** Messages per person in 24 hours (counted in the database). */
export const FEEDBACK_DAILY_LIMIT = 5;

export interface FeedbackInput {
  category: FeedbackCategory;
  message: string;
  contactOk: boolean;
}

export type FeedbackProblems = Partial<Record<"category" | "message", string>>;

/** Characters as Postgres counts them (code points, so an emoji is one). */
export const characterCount = (text: string) => Array.from(text).length;

export function checkFeedback(input: unknown): { ok: true; feedback: FeedbackInput } | { ok: false; problems: FeedbackProblems } {
  const v = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const problems: FeedbackProblems = {};
  const category = FEEDBACK_CATEGORIES.find((c) => c.id === v.category)?.id;
  if (!category) problems.category = "Choose what your message is about.";
  const message = typeof v.message === "string" ? v.message.trim() : "";
  const length = characterCount(message);
  if (length < FEEDBACK_MIN) problems.message = `Write at least ${FEEDBACK_MIN} characters.`;
  else if (length > FEEDBACK_MAX) problems.message = `Keep it to ${FEEDBACK_MAX.toLocaleString("en")} characters or fewer.`;
  if (problems.category || problems.message || !category) return { ok: false, problems };
  return { ok: true, feedback: { category, message, contactOk: v.contactOk === true } };
}
