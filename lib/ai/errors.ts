export type AiErrorCode =
  | "unauthenticated"
  | "daily_limit"
  | "busy"
  | "bad_output"
  | "not_configured"
  | "not_found"
  | "invalid"
  | "duplicate"
  | "too_large"
  | "failed";

export const AI_ERROR_MESSAGES: Record<AiErrorCode, string> = {
  unauthenticated: "Log in to use the AI study tools.",
  daily_limit: "You've used all your AI requests for today. They reset at midnight UTC. Saved results still open as usual.",
  busy: "The AI is busy, try again in a minute.",
  bad_output: "The AI gave an answer we couldn't read. Please try again.",
  not_configured: "AI isn't set up on this server yet.",
  not_found: "This material doesn't exist or is private.",
  invalid: "That request wasn't valid. Please reload the page and try again.",
  duplicate: "This is already being generated. It will appear in a moment.",
  too_large: "This material is too long for the AI to read in one go. Try a shorter file, or ask about one part of it.",
  failed: "Something went wrong with the AI. Please try again.",
};

export const AI_ERROR_STATUS: Record<AiErrorCode, number> = {
  unauthenticated: 401,
  daily_limit: 429,
  busy: 503,
  bad_output: 502,
  not_configured: 503,
  not_found: 404,
  invalid: 400,
  duplicate: 409,
  too_large: 413,
  failed: 500,
};

/** An error the UI can show as is. Thrown on the server, rebuilt from the response on the client. */
export class AiError extends Error {
  code: AiErrorCode;
  constructor(code: AiErrorCode, message: string = AI_ERROR_MESSAGES[code]) {
    super(message);
    this.name = "AiError";
    this.code = code;
  }
}
