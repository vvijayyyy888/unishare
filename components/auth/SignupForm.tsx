"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  AFTER_LOGIN,
  authErrorMessage,
  emailProblem,
  PASSWORD_MIN,
  passwordProblem,
  reportAuthError,
  safeNext,
  type AuthErrorDetails,
} from "@/lib/auth";
import type { UniversityChoice } from "@/lib/courses";
import { afterLoginFor } from "@/lib/plans";
import { createClient } from "@/lib/supabase/client";
import type { UploaderRole } from "@/lib/types";
import UniversityPicker from "../UniversityPicker";
import { Alert, AuthCard, DevErrorDetails, Field, fieldProps } from "./AuthUI";
import GoogleButton from "./GoogleButton";

type Errors = Partial<Record<"fullName" | "email" | "password" | "university", string>>;

export default function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  // ?plan=pro (from the pricing section) leads to the early-access page once signed in.
  const next = safeNext(params.get("next"), afterLoginFor(params.get("plan")));

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UploaderRole>("student");
  const [university, setUniversity] = useState<UniversityChoice | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [devError, setDevError] = useState<AuthErrorDetails | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function validate(): Errors {
    const e: Errors = {};
    if (fullName.trim().length < 2) e.fullName = "Please enter your full name.";
    else if (fullName.trim().length > 120) e.fullName = "That name is too long (120 characters max).";
    const emailErr = emailProblem(email);
    if (emailErr) e.email = emailErr;
    const pwErr = passwordProblem(password);
    if (pwErr) e.password = pwErr;
    if (!university) e.university = "Please choose your university from the list (or add it if it's missing).";
    else if (university.name.trim().length > 160) e.university = "That's too long (160 characters max).";
    return e;
  }

  async function onSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    const found = validate();
    setErrors(found);
    setFormError(null);
    const first = Object.keys(found)[0];
    if (first) {
      document.getElementById(`signup-${first}`)?.focus();
      return;
    }

    setBusy(true);
    setDevError(null);
    const context = { email: email.trim(), role };
    let result;
    try {
      result = await createClient().auth.signUp({
        email: email.trim(),
        password,
        options: {
          // Read by the handle_new_user trigger to create the profile row. A university that isn't
          // listed yet (no id) is added, unverified, from its name.
          data: {
            full_name: fullName.trim(),
            role,
            university: university?.name.trim(),
            ...(university?.id ? { university_id: university.id } : {}),
          },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        },
      });
    } catch (err) {
      // Thrown, not returned: e.g. missing env vars or a network failure.
      const details = reportAuthError("signup", err, context);
      setDevError(details);
      setFormError(authErrorMessage(details));
      setBusy(false);
      return;
    }
    setBusy(false);

    const { data, error } = result;
    if (error) {
      setDevError(reportAuthError("signup", error, context));
      setFormError(authErrorMessage(error));
      return;
    }
    // With email confirmation on, Supabase hides existing accounts by returning a user with no identities.
    if (data.user && data.user.identities?.length === 0) {
      const existing = { code: "user_already_exists", message: "User already registered (identities: [])" };
      setDevError(reportAuthError("signup", existing, context));
      setFormError(authErrorMessage(existing));
      return;
    }
    if (data.session) {
      // Email confirmation is off: already signed in.
      router.replace(next);
      router.refresh();
      return;
    }
    setSentTo(email.trim());
  }

  const loginHref = next !== AFTER_LOGIN ? `/login?next=${encodeURIComponent(next)}` : "/login";

  if (sentTo) {
    return (
      <AuthCard title="Check your email">
        <Alert tone="success">
          We sent a confirmation link to <strong>{sentTo}</strong>. Open it on this device to finish
          creating your account.
        </Alert>
        <p className="mt-4 text-sm text-muted">
          Can&apos;t find it? Check your spam folder, or{" "}
          <Link href={loginHref} className="link">
            go to log in
          </Link>{" "}
          to resend it.
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Create your account"
      subtitle="Share materials and study them with AI tools."
      footer={
        <>
          Already have an account?{" "}
          <Link href={loginHref} className="link">
            Log in
          </Link>
        </>
      }
    >
      {/* Shown only when Google sign-in is enabled in Supabase. */}
      <GoogleButton next={next} label="Sign up with Google" divider="or with email" dividerPosition="after" />

      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field id="signup-fullName" label="Full name" error={errors.fullName}>
          <input
            {...fieldProps("signup-fullName", errors.fullName)}
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </Field>
        <Field id="signup-email" label="Email" error={errors.email}>
          <input
            {...fieldProps("signup-email", errors.email)}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field
          id="signup-password"
          label="Password"
          error={errors.password}
          hint={`At least ${PASSWORD_MIN} characters, including a letter and a number.`}
        >
          <input
            {...fieldProps("signup-password", errors.password, "hint")}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>

        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold">I am a</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["student", "professor"] as const).map((r) => (
              <label
                key={r}
                className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${
                  role === r ? "border-foreground bg-subtle" : "border-field-border bg-field hover:bg-subtle"
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  value={r}
                  checked={role === r}
                  onChange={() => setRole(r)}
                  className="accent-foreground"
                />
                {r === "student" ? "Student" : "Professor"}
              </label>
            ))}
          </div>
        </fieldset>

        <Field id="signup-university" label="University" error={errors.university}>
          <UniversityPicker
            id="signup-university"
            value={university}
            onChange={(u) => {
              setUniversity(u);
              if (u) setErrors((prev) => ({ ...prev, university: undefined }));
            }}
            addMode="later"
            invalid={!!errors.university}
            describedBy={errors.university ? "signup-university-error" : undefined}
          />
        </Field>

        {formError && (
          <Alert tone="error">
            {formError}
            <DevErrorDetails details={devError} />
          </Alert>
        )}

        <button type="submit" disabled={busy} className="btn-primary w-full py-2.5">
          {busy ? "Creating account…" : "Create account"}
        </button>
      </form>
    </AuthCard>
  );
}
