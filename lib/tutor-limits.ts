// Limits of the AI Tutor shared by the server (lib/ai/tutor.ts) and the browser (the question box).

/** The longest message a student can send the tutor, quoted passage included (the server and the database check it). */
export const MAX_TUTOR_MESSAGE_CHARS = 2_000;

/** How many messages of the conversation the model sees, the new question included. */
export const TUTOR_CONTEXT_MESSAGES = 10;

/**
 * A material with at least this much text is split into searchable pieces, and the tutor sends only the ones
 * that fit the question. Shorter materials are always sent whole.
 */
export const RETRIEVAL_MIN_CHARS = 6_000;
