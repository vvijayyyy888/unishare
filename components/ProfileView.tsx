"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDate, initials, roleLabel } from "@/lib/format";
import { useMaterialsVersion } from "@/lib/material-events";
import { countMaterialsByUploader, updateProfile } from "@/lib/materials";
import { createClient } from "@/lib/supabase/client";
import type { UploaderRole } from "@/lib/types";
import { refreshUniversities, UniversityOptions } from "@/lib/universities";
import { displayName, useAuth } from "./AuthProvider";
import { Alert, Field, fieldProps } from "./auth/AuthUI";

export default function ProfileView() {
  const { auth } = useAuth();

  if (auth.status === "loading") {
    return <div className="panel h-64 animate-pulse" aria-busy="true" aria-label="Loading profile" />;
  }
  if (auth.status === "signedOut") {
    return (
      <Alert tone="info">
        Please{" "}
        <Link href="/login?next=/profile" className="link">
          log in
        </Link>{" "}
        to see your profile.
      </Alert>
    );
  }

  return (
    <div className="space-y-8">
      <ProfileForm key={auth.user.id} />
      <MyUploads userId={auth.user.id} />
    </div>
  );
}

function ProfileForm() {
  const { auth, refreshProfile } = useAuth();
  const profile = auth.status === "signedIn" ? auth.profile : null;
  const name = displayName(auth);

  const [fullName, setFullName] = useState(profile?.fullName ?? name);
  const [university, setUniversity] = useState(profile?.university ?? "");
  const [role, setRole] = useState<UploaderRole>(profile?.role ?? "student");
  const [errors, setErrors] = useState<{ fullName?: string; university?: string }>({});
  const [result, setResult] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  if (auth.status !== "signedIn") return null;
  const userId = auth.user.id;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const found = {
      fullName:
        fullName.trim().length < 2
          ? "Please enter your full name."
          : fullName.trim().length > 120
            ? "Keep it under 120 characters."
            : undefined,
      university: university.trim().length > 160 ? "Keep it under 160 characters." : undefined,
    };
    setErrors(found);
    setResult(null);
    if (found.fullName || found.university) return;

    setSaving(true);
    try {
      await updateProfile(createClient(), userId, {
        fullName: fullName.trim(),
        role,
        university: university.trim(),
      });
      await refreshProfile();
      refreshUniversities();
      setResult({ tone: "success", text: "Profile saved." });
    } catch (err) {
      setResult({ tone: "error", text: err instanceof Error ? err.message : "Could not save your profile." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="profile-heading" className="panel p-5 sm:p-6">
      <div className="flex items-center gap-4">
        <span
          aria-hidden="true"
          className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-primary text-lg font-bold text-on-primary"
        >
          {initials(name)}
        </span>
        <div className="min-w-0">
          <h1 id="profile-heading" className="truncate text-3xl font-semibold tracking-tight">
            {name}
          </h1>
          <p className="truncate text-sm text-muted">
            {auth.user.email}
            {profile && <> · {roleLabel[profile.role]} · Joined {formatDate(profile.createdAt)}</>}
          </p>
        </div>
      </div>

      {!profile && (
        <div className="mt-4">
          <Alert tone="error">
            We couldn&apos;t find your profile row. Has <code>supabase/schema.sql</code> been run? Saving
            below won&apos;t work until it exists.
          </Alert>
        </div>
      )}

      <form onSubmit={onSubmit} noValidate className="mt-6 grid gap-4 sm:grid-cols-2">
        <Field id="profile-name" label="Full name" error={errors.fullName}>
          <input
            {...fieldProps("profile-name", errors.fullName)}
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </Field>
        <UniversityOptions id="profile-university-options" />
        <Field id="profile-university" label="University" error={errors.university}>
          <input
            {...fieldProps("profile-university", errors.university)}
            list="profile-university-options"
            autoComplete="organization"
            value={university}
            onChange={(e) => setUniversity(e.target.value)}
          />
        </Field>
        <Field id="profile-role" label="Role" hint="Shown as a badge on everything you upload.">
          <select
            {...fieldProps("profile-role", undefined, "hint")}
            value={role}
            onChange={(e) => setRole(e.target.value as UploaderRole)}
          >
            <option value="student">Student</option>
            <option value="professor">Professor</option>
          </select>
        </Field>
        <div className="flex items-end gap-3 sm:justify-end">
          <button type="submit" disabled={saving || !profile} className="btn-primary px-5 py-2.5">
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
        {result && (
          <div className="sm:col-span-2">
            <Alert tone={result.tone}>{result.text}</Alert>
          </div>
        )}
      </form>
    </section>
  );
}

/** A pointer to My uploads, where the user's materials are listed, searched and deleted. */
function MyUploads({ userId }: { userId: string }) {
  const version = useMaterialsVersion();
  const [count, setCount] = useState<{ userId: string; total: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    countMaterialsByUploader(createClient(), userId)
      .then((total) => !cancelled && setCount({ userId, total }))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId, version]);

  const total = count?.userId === userId ? count.total : null;
  return (
    <section id="uploads" aria-labelledby="uploads-heading" className="panel flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
      <div>
        <h2 id="uploads-heading" className="text-lg font-semibold">
          My uploads
        </h2>
        <p className="mt-1 text-sm text-muted">
          {total === null ? "Counting…" : total === 0 ? "You haven't uploaded anything yet." : `You've shared ${total} ${total === 1 ? "material" : "materials"}.`}
        </p>
      </div>
      <Link href="/my-uploads" className="btn-secondary">
        Manage my uploads →
      </Link>
    </section>
  );
}
