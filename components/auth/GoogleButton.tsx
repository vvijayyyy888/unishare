"use client";

import { useState } from "react";
import { authErrorMessage, reportAuthError, type AuthErrorDetails } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";
import { supabaseEnv } from "@/lib/supabase/env";
import { Alert, DevErrorDetails } from "./AuthUI";

const NOT_CONFIGURED =
  "Google sign-in isn't set up yet. Please use your email and password for now.";

/** Is the Google provider enabled? `null` when we can't tell (then we just try). */
async function googleEnabled(): Promise<boolean | null> {
  try {
    const { url, anonKey } = supabaseEnv();
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey } });
    if (!res.ok) return null;
    const settings = (await res.json()) as { external?: Record<string, boolean> };
    return Boolean(settings.external?.google);
  } catch {
    return null;
  }
}

export default function GoogleButton({ next, label = "Continue with Google" }: { next: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devError, setDevError] = useState<AuthErrorDetails | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    setDevError(null);
    // Check first: if the provider is off, Supabase would show a raw JSON error page.
    if ((await googleEnabled()) === false) {
      setDevError(
        reportAuthError("google sign-in", {
          code: "provider_disabled",
          message: "Google provider is not enabled (GET /auth/v1/settings → external.google = false)",
        }),
      );
      setError(NOT_CONFIGURED);
      setBusy(false);
      return;
    }
    try {
      const { error } = await createClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      if (error) throw error;
      // On success the browser is already navigating to Google.
    } catch (err) {
      const details = reportAuthError("google sign-in", err);
      setDevError(details);
      const message = authErrorMessage(details);
      setError(/provider is not enabled|unsupported provider/i.test(message) ? NOT_CONFIGURED : message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={start}
        disabled={busy}
        className="flex w-full items-center justify-center gap-3 rounded-full border border-field-border bg-field px-5 py-2.5 text-sm font-medium transition-colors hover:bg-subtle disabled:opacity-60"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
          <path fill="#FBBC05" d="M5.84 14.09A6.6 6.6 0 0 1 5.49 12c0-.73.13-1.43.35-2.09V7.07H2.18A11 11 0 0 0 1 12c0 1.78.43 3.45 1.18 4.93l3.66-2.84z" />
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.56 10.56 0 0 0 12 1 11 11 0 0 0 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
        </svg>
        {busy ? "Connecting to Google…" : label}
      </button>
      {error && (
        <Alert tone="info">
          {error}
          <DevErrorDetails details={devError} />
        </Alert>
      )}
    </div>
  );
}
