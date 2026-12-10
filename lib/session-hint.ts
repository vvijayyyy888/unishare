// A hint, not a check: the Supabase session cookie is readable by the page (it isn't
// httpOnly), so its presence means someone is probably signed in. Whatever needs the
// truth asks Supabase, and proxy.ts guards the protected pages either way.

/** The session cookie (sb-<project>-auth-token, in parts when long), not the sign-up code verifier beside it. */
export const SESSION_COOKIE = /(?:^|;\s*)sb-[^=;]+-auth-token(?:\.\d+)?=/;

export const hasSessionCookie = () => SESSION_COOKIE.test(document.cookie);

/** Runs before the first paint (SiteHeader), so a signed-in visitor is never shown Log in first (app/globals.css). */
export const sessionHintScript = `if(${SESSION_COOKIE}.test(document.cookie))document.documentElement.setAttribute("data-session","")`;
