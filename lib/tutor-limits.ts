// Limits of the AI Tutor shared by the server (lib/ai/tutor.ts) and the browser (the question box).

/** The longest message a student can send the tutor, quoted passage included (the server and the database check it). */
export const MAX_TUTOR_MESSAGE_CHARS = 2_000;

/** How many messages of the conversation the model sees, the new question included. */
export const TUTOR_CONTEXT_MESSAGES = 10;
