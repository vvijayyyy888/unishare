"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { AFTER_LOGIN, authErrorMessage, emailProblem, reportAuthError, safeNext, type AuthErrorDetails } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";
import { Alert, AuthCard, DevErrorDetails, Field, fieldProps } from "./AuthUI";
import GoogleButton from "./GoogleButton";

// Messages the auth callback can send back here via ?error= / ?message=.
const NOTICES: Record<string, { tone: "error" | "success" | "info"; text: string }> = {
  link: {
    tone: "error",
    text: "That link is invalid or has expired. It may also have been opened in a different browser. Please log in, or request a new link.",
  },
  confirmed: { tone: "success", text: "Your email is confirmed. You can log in now." },
  "password-updated": { tone: "success", text: "Your password was updated. Log in with your new password." },
};

/** The log in form: the /login page, or (embedded) the log in pop-up of the landing page, without a heading and frame of its own. */
export default function LoginForm({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  // Other query parameters (an old ?plan=pro link, for one) are ignored.
  const next = safeNext(params.get("next"));
  const notice = NOTICES[params.get("error") ?? params.get("message") ?? ""];
  const providerError = params.get("error_description");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [devError, setDevError] = useState<AuthErrorDetails | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [resent, setResent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const found = {
      email: emailProblem(email) ?? undefined,
      password: password ? undefined : "Please enter your password.",
    };
    setErrors(found);
    setFormError(null);
    setUnconfirmed(false);
    if (found.email || found.password) {
      document.getElementById(found.email ? "login-email" : "login-password")?.focus();
      return;
    }

    setBusy(true);
    setDevError(null);
    try {
      const { error } = await createClient().auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setDevError(reportAuthError("login", error, { email: email.trim() }));
        setFormError(authErrorMessage(error));
        setUnconfirmed(error.code === "email_not_confirmed");
        setBusy(false);
        return;
      }
    } catch (err) {
      // Thrown, not returned: e.g. missing env vars or a network failure.
      const details = reportAuthError("login", err, { email: email.trim() });
      setDevError(details);
      setFormError(authErrorMessage(details));
      setBusy(false);
      return;
    }
    router.replace(next);
    router.refresh();
  }

  async function resend() {
    setDevError(null);
    try {
      const { error } = await createClient().auth.resend({
        type: "signup",
        email: email.trim(),
        options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      if (error) throw error;
      setResent(true);
    } catch (err) {
      const details = reportAuthError("resend confirmation", err, { email: email.trim() });
      setDevError(details);
      setFormError(authErrorMessage(details));
    }
  }

  const signupHref = next !== AFTER_LOGIN ? `/signup?next=${encodeURIComponent(next)}` : "/signup";

  return (
    <AuthCard
      bare={embedded}
      title="Log in"
      subtitle={next === "/upload" ? "Log in to upload study materials." : "Welcome back to UniShare."}
      footer={
        <>
          New to UniShare?{" "}
          <Link href={signupHref} className="link">
            Create an account
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
        {providerError && <Alert tone="error">Sign-in was cancelled or failed: {providerError}</Alert>}
      </div>

      <form onSubmit={onSubmit} noValidate className={`space-y-4 ${notice || providerError ? "mt-4" : ""}`}>
        <Field id="login-email" label="Email" error={errors.email}>
          <input
            {...fieldProps("login-email", errors.email)}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="login-password" className="text-sm font-semibold">
              Password
            </label>
            <Link href="/forgot-password" className="text-sm link">
              Forgot password?
            </Link>
          </div>
          <input
            {...fieldProps("login-password", errors.password)}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {errors.password && (
            <p id="login-password-error" className="mt-1 text-sm font-medium text-danger">
              {errors.password}
            </p>
          )}
        </div>

        {formError && (
          <Alert tone="error">
            {formError}
            {unconfirmed && !resent && (
              <>
                {" "}
                <button type="button" onClick={resend} className="rounded font-semibold underline">
                  Resend confirmation email
                </button>
              </>
            )}
            {resent && " We've sent a new confirmation link."}
            <DevErrorDetails details={devError} />
          </Alert>
        )}

        <button type="submit" disabled={busy} className="btn-primary w-full py-2.5">
          {busy ? "Logging in…" : "Log in"}
        </button>
      </form>

      {/* Shown only when Google sign-in is enabled in Supabase. */}
      <GoogleButton next={next} divider="or" dividerPosition="before" />
    </AuthCard>
  );
}
