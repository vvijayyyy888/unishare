"use client";

import Link from "next/link";
import { useState } from "react";
import { authErrorMessage, emailProblem } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";
import { Alert, AuthCard, Field, fieldProps } from "./AuthUI";

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const problem = emailProblem(email);
    setError(problem ?? undefined);
    setFormError(null);
    if (problem) {
      document.getElementById("forgot-email")?.focus();
      return;
    }
    setBusy(true);
    const { error } = await createClient().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    setBusy(false);
    if (error) setFormError(authErrorMessage(error));
    else setSent(true);
  }

  return (
    <AuthCard
      title="Reset your password"
      subtitle="Enter your account email and we'll send you a link to choose a new password."
      footer={
        <Link href="/login" className="link">
          ← Back to log in
        </Link>
      }
    >
      {sent ? (
        // Same message whether or not the account exists, so emails can't be probed.
        <Alert tone="success">
          If an account exists for <strong>{email.trim()}</strong>, a reset link is on its way. Open it
          on this device. It expires after one hour.
        </Alert>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <Field id="forgot-email" label="Email" error={error}>
            <input
              {...fieldProps("forgot-email", error)}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          {formError && <Alert tone="error">{formError}</Alert>}
          <button type="submit" disabled={busy} className="btn-primary w-full py-2.5">
            {busy ? "Sending…" : "Send reset link"}
          </button>
        </form>
      )}
    </AuthCard>
  );
}
