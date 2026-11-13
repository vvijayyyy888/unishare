import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { authErrorDetails, safeNext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * Landing point for links in Supabase emails (sign-up confirmation, password reset)
 * and for Google OAuth. Exchanges the one-time code for a session cookie, then
 * sends the user on to ?next=.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const next = safeNext(searchParams.get("next"));
  const redirect = (path: string) => NextResponse.redirect(new URL(path, request.url));

  // Provider errors (e.g. the user cancelled Google sign-in).
  const providerError = searchParams.get("error_description");
  if (providerError) {
    return redirect(`/login?error_description=${encodeURIComponent(providerError)}`);
  }

  const supabase = await createClient();
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  if (code) {
    // PKCE flow (default): OAuth, and email links that go through Supabase's /verify.
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return redirect(next);
    console.error("[auth] callback code exchange failed (server)", authErrorDetails(error));
  } else if (tokenHash && type) {
    // Custom email templates that link here with token_hash directly.
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return redirect(type === "recovery" ? "/reset-password" : next);
    console.error(`[auth] callback verifyOtp (${type}) failed (server)`, authErrorDetails(error));
  } else {
    console.error("[auth] callback called without code or token_hash (server)");
  }

  return redirect("/login?error=link");
}
