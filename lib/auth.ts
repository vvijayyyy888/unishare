/** Only allow same-site relative redirects ("/upload"), never "//evil.com" or absolute URLs. */
/** Where people land after logging in or signing up, unless a link asked for another page. */
export const AFTER_LOGIN = "/browse";

export function safeNext(next: string | null | undefined, fallback = AFTER_LOGIN): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}

/** Map Supabase Auth errors to messages a student can act on. */
export function authErrorMessage(
  error: { message?: string; code?: string; status?: number } | null | undefined,
): string {
  const code = error?.code ?? "";
  const msg = error?.message ?? "";
  const status = error?.status;
  if (code === "invalid_credentials" || /invalid login credentials/i.test(msg))
    return "That email and password don't match. Check them and try again.";
  if (code === "email_not_confirmed" || /email not confirmed/i.test(msg))
    return "Please confirm your email first. We sent you a link when you signed up.";
  if (code === "user_already_exists" || /already registered/i.test(msg))
    return "An account with this email already exists. Try logging in instead.";
  if (code === "weak_password" || /password should/i.test(msg))
    return "That password is too weak. Use at least 8 characters with a mix of letters and numbers.";
  if (code === "same_password") return "Your new password must be different from the old one.";
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || /rate limit/i.test(msg))
    return "Too many attempts. Please wait a minute and try again.";
  if (code === "email_address_invalid" || /invalid.*email/i.test(msg)) return "Please enter a valid email address.";
  if (code === "signup_disabled") return "New sign-ups are currently disabled.";
  // Only the exact 401 Supabase returns for a bad key; any other error keeps its own message.
  if (status === 401 && /^invalid api key$/i.test(msg.trim()))
    return "Supabase rejected the API key. Check NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local, then restart the dev server.";
  if (/failed to fetch|network/i.test(msg)) return "Can't reach the server. Check your connection and try again.";
  return msg || "Something went wrong. Please try again.";
}

// ---- Error reporting ----

export interface AuthErrorDetails {
  name?: string;
  status?: number;
  code?: string;
  message: string;
}

/** Pull the useful fields off a Supabase AuthError (or anything thrown). */
export function authErrorDetails(error: unknown): AuthErrorDetails {
  if (error && typeof error === "object") {
    const e = error as { name?: unknown; status?: unknown; code?: unknown; message?: unknown };
    return {
      name: typeof e.name === "string" ? e.name : undefined,
      status: typeof e.status === "number" ? e.status : undefined,
      code: typeof e.code === "string" ? e.code : undefined,
      message: typeof e.message === "string" ? e.message : String(error),
    };
  }
  return { message: String(error) };
}

/**
 * Log an auth failure to the browser console and, in development, to the
 * `next dev` terminal via /api/dev/auth-log. Returns the extracted details.
 * Never pass passwords or tokens in `context`.
 *
 * `level: "warn"` is for expected setup states (e.g. a sign-in provider that
 * isn't enabled yet): in development, Next.js shows every console.error as an
 * error overlay, which would make a configuration notice look like a crash.
 */
export function reportAuthError(
  action: string,
  error: unknown,
  context?: Record<string, string>,
  { level = "error" }: { level?: "error" | "warn" } = {},
): AuthErrorDetails {
  const details = authErrorDetails(error);
  if (level === "warn") console.warn(`[auth] ${action}: not available`, details);
  else console.error(`[auth] ${action} failed`, details, error);
  if (process.env.NODE_ENV === "development") {
    fetch("/api/dev/auth-log", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, error: details, context }),
      keepalive: true,
    }).catch(() => {});
  }
  return details;
}

export const PASSWORD_MIN = 8;

export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) return "Include at least one letter and one number.";
  return null;
}

export function emailProblem(email: string): string | null {
  if (!email.trim()) return "Please enter your email.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return "Please enter a valid email address.";
  return null;
}
