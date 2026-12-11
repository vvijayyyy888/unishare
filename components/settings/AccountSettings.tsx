"use client";

import type { User } from "@supabase/supabase-js";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { confirmationMatches, DELETE_WORD } from "@/lib/account-deletion";
import { passwordProblem } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";
import { displayName, useAuth } from "../AuthProvider";
import { Alert, Field, fieldProps } from "../auth/AuthUI";
import { RoleBadge } from "../Badges";
import { SectionHeader, SettingsGroup, SettingsRow } from "./SettingsParts";

/** Signs in with email and password (Google-only accounts have none). */
function hasPassword(user: User): boolean {
  const providers = user.app_metadata?.providers;
  return (Array.isArray(providers) && providers.includes("email")) || !!user.identities?.some((i) => i.provider === "email");
}

const dangerButton = "rounded-full bg-danger-solid px-5 py-2.5 text-sm font-semibold text-on-danger hover:opacity-90 disabled:opacity-60";

/** Settings → Account: who you are (editing lives on Profile), password, signing out, deleting the account. */
export default function AccountSettings() {
  const { auth } = useAuth();

  if (auth.status === "loading") {
    return <div className="panel h-64 animate-pulse" aria-busy="true" aria-label="Loading your account" />;
  }
  if (auth.status === "signedOut") {
    return (
      <Alert tone="info">
        Please{" "}
        <Link href="/login?next=/settings/account" className="link">
          log in
        </Link>{" "}
        to see your account.
      </Alert>
    );
  }

  const { user, profile } = auth;
  const withPassword = hasPassword(user);
  return (
    <section aria-labelledby="account-title">
      <SectionHeader id="account-title" title="Account" />

      <SettingsGroup title="Profile">
        <SettingsRow label="Name">
          <p className="truncate text-sm">{displayName(auth)}</p>
        </SettingsRow>
        <SettingsRow label="Email" help="You sign in with it. It can't be changed here.">
          <p className="truncate text-sm">{user.email}</p>
        </SettingsRow>
        <SettingsRow label="University">
          <p className="truncate text-sm">{profile?.university || <span className="text-muted">Not set</span>}</p>
        </SettingsRow>
        <SettingsRow label="Role" help="Shown as a badge on everything you upload.">
          {profile ? <RoleBadge role={profile.role} /> : <span className="text-sm text-muted">Unknown</span>}
        </SettingsRow>
        <div className="flex justify-end p-4 sm:p-5">
          <Link href="/profile" className="btn-secondary">
            Edit profile
          </Link>
        </div>
      </SettingsGroup>

      <SettingsGroup title="Password">
        {withPassword ? (
          <ChangePassword />
        ) : (
          <p className="p-4 text-sm text-muted sm:p-5">You sign in with Google, so there&apos;s no UniShare password to change.</p>
        )}
      </SettingsGroup>

      <SettingsGroup title="Session">
        <SettingsRow label="Sign out" help="Signs you out on this device.">
          <SignOut />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="Danger zone">
        <SettingsRow label="Delete account" help="Deletes your account, your materials and your Library for good. This can't be undone.">
          <DeleteAccount email={user.email ?? ""} withPassword={withPassword} />
        </SettingsRow>
      </SettingsGroup>
    </section>
  );
}

function SignOut() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await createClient().auth.signOut();
        router.push("/");
        router.refresh();
      }}
      className="btn-secondary"
    >
      {busy ? "Signing out…" : "Sign out"}
    </button>
  );
}

function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [errors, setErrors] = useState<{ current?: string; next?: string; repeat?: string }>({});
  const [result, setResult] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const found = {
      current: current ? undefined : "Enter your current password.",
      next: passwordProblem(next) ?? (next && next === current ? "Choose a password that's different from your current one." : undefined),
      repeat: repeat === next ? undefined : "The two new passwords don't match.",
    };
    setErrors(found);
    setResult(null);
    if (found.current || found.next || found.repeat) return;
    setBusy(true);
    try {
      const res = await fetch("/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; field?: "current" | "new" };
      if (res.ok) {
        setCurrent("");
        setNext("");
        setRepeat("");
        setResult({ tone: "success", text: "Your password was changed." });
      } else if (body.field === "current") setErrors({ current: body.error });
      else if (body.field === "new") setErrors({ next: body.error });
      else setResult({ tone: "error", text: body.error ?? "Your password couldn't be changed. Please try again." });
    } catch {
      setResult({ tone: "error", text: "Your password couldn't be changed. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 p-4 sm:p-5 @md:grid-cols-2">
      <div className="@md:col-span-2">
        <Field id="password-current" label="Current password" error={errors.current}>
          <input {...fieldProps("password-current", errors.current)} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
      </div>
      <Field id="password-new" label="New password" error={errors.next} hint="At least 8 characters.">
        <input {...fieldProps("password-new", errors.next, "hint")} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
      </Field>
      <Field id="password-repeat" label="New password again" error={errors.repeat}>
        <input {...fieldProps("password-repeat", errors.repeat)} type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
      </Field>
      <div className="flex justify-end @md:col-span-2">
        <button type="submit" disabled={busy} className="btn-primary px-5 py-2.5">
          {busy ? "Changing…" : "Change password"}
        </button>
      </div>
      {result && (
        <div className="@md:col-span-2">
          <Alert tone={result.tone}>{result.text}</Alert>
        </div>
      )}
    </form>
  );
}

function DeleteAccount({ email, withPassword }: { email: string; withPassword: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={dangerButton}>
        Delete account…
      </button>
      {open && <DeleteDialog email={email} withPassword={withPassword} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * The confirmation: what goes and what stays, the email address or DELETE typed out, and the current
 * password (or, for Google accounts, a sign-in within the last 10 minutes, which the server checks).
 * A native modal dialog: focus stays inside, Escape cancels, and focus returns to the button after.
 */
function DeleteDialog({ email, withPassword, onClose }: { email: string; withPassword: boolean; onClose: () => void }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirm, setConfirm] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; reauth?: boolean } | null>(null);
  const ready = confirmationMatches(confirm, email) && (!withPassword || password.length > 0);

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm, password: withPassword ? password : undefined }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; code?: string };
      if (res.ok && body.ok) {
        // The server already signed out; this clears what the browser still holds.
        await createClient().auth.signOut({ scope: "local" }).catch(() => {});
        router.push("/");
        router.refresh();
        return;
      }
      setError({ text: body.error ?? "Your account couldn't be deleted. Please try again.", reauth: body.code === "reauth" });
    } catch {
      setError({ text: "Your account couldn't be deleted. Check your connection and try again." });
    }
    setBusy(false);
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="delete-title"
      aria-describedby="delete-text"
      onCancel={(e) => {
        if (busy) e.preventDefault();
        else onClose();
      }}
      onClose={() => !busy && onClose()}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] overflow-y-auto rounded-3xl border border-border glass-float p-0 text-foreground backdrop:bg-scrim"
    >
      <form onSubmit={onSubmit} noValidate className="p-6">
        <h2 id="delete-title" className="text-lg font-semibold">
          Delete your account?
        </h2>
        <div id="delete-text" className="mt-2 space-y-3 text-sm text-muted">
          <p>This deletes, for good:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>your materials, public and private, and their files;</li>
            <li>your Library and its folders, your saved mind maps, and the AI results made from your materials;</li>
            <li>your settings, your feedback, your activity history, your profile and your sign-in.</li>
          </ul>
          <p>
            Other people&apos;s Library items for your materials disappear too. Reports you filed and moderation records stay, without your name. This can&apos;t be
            undone.
          </p>
        </div>
        <div className="mt-5 space-y-4">
          <Field id="delete-confirm" label={`Type your email address or ${DELETE_WORD} to confirm`}>
            <input {...fieldProps("delete-confirm")} autoComplete="off" spellCheck={false} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
          {withPassword ? (
            <Field id="delete-password" label="Your current password">
              <input {...fieldProps("delete-password")} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
          ) : (
            <p className="text-sm text-muted">For your safety, you need to have signed in within the last 10 minutes.</p>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-4 rounded-xl border-l-4 border-danger-border bg-danger-soft px-3 py-2 text-sm text-foreground">
            {error.text}{" "}
            {error.reauth && (
              // Signed in, the login page would send you straight back: sign out first.
              <button
                type="button"
                className="link"
                onClick={async () => {
                  await createClient().auth.signOut();
                  router.push("/login?next=/settings/account");
                }}
              >
                Sign in again
              </button>
            )}
          </p>
        )}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={() => dialog.current?.close()} disabled={busy} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={!ready || busy} className={dangerButton}>
            {busy ? "Deleting…" : "Delete my account"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
