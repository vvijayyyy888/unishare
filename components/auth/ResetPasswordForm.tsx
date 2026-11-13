"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authErrorMessage, PASSWORD_MIN, passwordProblem } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "../AuthProvider";
import { Alert, AuthCard, Field, fieldProps } from "./AuthUI";

export default function ResetPasswordForm() {
  const router = useRouter();
  const { auth } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (auth.status === "loading") {
    return <AuthCard title="Choose a new password"><p className="text-sm text-muted">Checking your reset link…</p></AuthCard>;
  }

  // The reset link signs the user in via /auth/callback; without a session it has expired.
  if (auth.status === "signedOut") {
    return (
      <AuthCard title="Reset link expired">
        <Alert tone="error">
          This password reset link is invalid or has expired. Reset links work once, for one hour, in
          the browser where you requested them.
        </Alert>
        <Link href="/forgot-password" className="btn-primary mt-4 inline-block">
          Request a new link
        </Link>
      </AuthCard>
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const found = {
      password: passwordProblem(password) ?? undefined,
      confirm: confirm !== password ? "The passwords don't match." : undefined,
    };
    setErrors(found);
    setFormError(null);
    if (found.password || found.confirm) {
      document.getElementById(found.password ? "reset-password" : "reset-confirm")?.focus();
      return;
    }
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setFormError(authErrorMessage(error));
      setBusy(false);
      return;
    }
    // Sign out so they log in fresh with the new password.
    await supabase.auth.signOut();
    router.replace("/login?message=password-updated");
    router.refresh();
  }

  return (
    <AuthCard title="Choose a new password" subtitle={`For ${auth.user.email}`}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field
          id="reset-password"
          label="New password"
          error={errors.password}
          hint={`At least ${PASSWORD_MIN} characters, including a letter and a number.`}
        >
          <input
            {...fieldProps("reset-password", errors.password, "hint")}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Field id="reset-confirm" label="Confirm new password" error={errors.confirm}>
          <input
            {...fieldProps("reset-confirm", errors.confirm)}
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </Field>
        {formError && <Alert tone="error">{formError}</Alert>}
        <button type="submit" disabled={busy} className="btn-primary w-full py-2.5">
          {busy ? "Saving…" : "Update password"}
        </button>
      </form>
    </AuthCard>
  );
}
