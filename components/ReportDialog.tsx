"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ANONYMOUS_REASONS, looksLikeEmail, MAX_REPORT_DETAILS, REPORT_REASONS, type ReportReason } from "@/lib/moderation";
import { useAuth } from "./AuthProvider";

/**
 * "Report this material": a modal <dialog> (focus trapped, Escape closes).
 * Copyright reports can be sent without logging in; the other reasons need an
 * account. The server applies the rules (one open report per person, hourly
 * limits) and never tells the uploader who reported.
 */
export default function ReportDialog({ materialId, materialTitle, onClose }: { materialId: string; materialTitle: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { auth } = useAuth();
  const pathname = usePathname();
  const id = useId();
  const [reason, setReason] = useState<ReportReason | "">("");
  const [details, setDetails] = useState("");
  const [holder, setHolder] = useState("");
  const [email, setEmail] = useState("");
  const [work, setWork] = useState("");
  const [accurate, setAccurate] = useState(false);
  const [website, setWebsite] = useState(""); // honeypot
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  const signedIn = auth.status === "signedIn";
  const needsLogin = !!reason && !signedIn && !ANONYMOUS_REASONS.includes(reason);
  const copyright = reason === "copyright";

  function validate(): string | null {
    if (!reason) return "Please choose a reason.";
    if (needsLogin) return "Please log in to report for this reason.";
    if (copyright) {
      if (!holder.trim()) return "Please give the rights holder's name.";
      if (!looksLikeEmail(email)) return "Please give a valid contact email.";
      if (!work.trim()) return "Please link to or describe the original work.";
      if (!accurate) return "Please confirm that the information is accurate.";
    }
    return null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = validate();
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          materialId,
          reason,
          details: details.trim(),
          ...(copyright ? { rightsHolderName: holder.trim(), contactEmail: email.trim(), originalWork: work.trim(), accurate } : {}),
          website,
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(data?.error ?? "Couldn't send the report. Please try again.");
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send the report. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const field = "field w-full";

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      onCancel={(e) => {
        if (busy) e.preventDefault();
        else onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-3xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50"
    >
      {sent ? (
        <div className="p-6 text-center">
          <span aria-hidden="true" className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-primary text-xl font-bold text-on-primary">
            ✓
          </span>
          <h2 id={`${id}-title`} className="mt-4 text-lg font-semibold">
            Thanks for the report
          </h2>
          <p className="mt-2 text-sm text-muted">
            A moderator will look at it. Your report is confidential: the uploader won&apos;t see who reported.
            {copyright && " We'll use your contact email if we need more information."}
          </p>
          <button type="button" onClick={onClose} className="btn-primary mt-6 px-6">
            Done
          </button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4 p-6">
          <div>
            <h2 id={`${id}-title`} className="text-lg font-semibold">
              Report this material
            </h2>
            <p className="mt-1 truncate text-sm text-muted" title={materialTitle}>
              “{materialTitle}”
            </p>
          </div>

          <fieldset className="space-y-1.5">
            <legend className="mb-1.5 text-sm font-medium">Reason</legend>
            {REPORT_REASONS.map((r) => (
              <label key={r.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2 text-sm ${reason === r.id ? "border-foreground bg-subtle" : "border-border hover:bg-subtle"}`}>
                <input type="radio" name={`${id}-reason`} value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} className="mt-0.5 accent-[var(--color-primary)]" />
                <span>
                  <span className="font-medium">{r.label}</span>
                  <span className="block text-xs text-muted">{r.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>

          {needsLogin ? (
            <p className="rounded-xl bg-subtle px-3 py-2 text-sm">
              Please{" "}
              <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="link font-medium">
                log in
              </Link>{" "}
              to report for this reason. Copyright reports can be sent without an account.
            </p>
          ) : (
            <>
              {copyright && (
                <div className="space-y-3 rounded-xl border border-border p-3">
                  <p className="text-xs text-muted">
                    For copyright notices we need to know who holds the rights and how to reach you. See the{" "}
                    <Link href="/copyright" target="_blank" className="link">
                      takedown policy
                    </Link>
                    .
                  </p>
                  <label className="block text-sm">
                    <span className="font-medium">Rights holder&apos;s name</span>
                    <input value={holder} onChange={(e) => setHolder(e.target.value)} maxLength={200} className={`${field} mt-1`} autoComplete="organization" />
                  </label>
                  <label className="block text-sm">
                    <span className="font-medium">Contact email</span>
                    <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} className={`${field} mt-1`} autoComplete="email" />
                  </label>
                  <label className="block text-sm">
                    <span className="font-medium">Link to, or description of, the original work</span>
                    <textarea value={work} onChange={(e) => setWork(e.target.value)} maxLength={1000} rows={2} className={`${field} mt-1`} />
                  </label>
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" checked={accurate} onChange={(e) => setAccurate(e.target.checked)} className="mt-0.5 accent-[var(--color-primary)]" />
                    I confirm this information is accurate and that I am, or represent, the rights holder.
                  </label>
                </div>
              )}

              <label className="block text-sm">
                <span className="font-medium">Details</span> <span className="text-muted">(optional)</span>
                <textarea
                  value={details}
                  onChange={(e) => setDetails(e.target.value.slice(0, MAX_REPORT_DETAILS))}
                  rows={3}
                  className={`${field} mt-1`}
                  placeholder="What's wrong with it?"
                />
                <span className="mt-1 block text-right text-xs text-muted tabular-nums">
                  {details.length}/{MAX_REPORT_DETAILS}
                </span>
              </label>

              {/* Honeypot: hidden from people, filled in by bots. */}
              <div className="hidden" aria-hidden="true">
                <label>
                  Website <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                </label>
              </div>
            </>
          )}

          {error && (
            <p role="alert" className="rounded-xl border-l-4 border-danger-border bg-danger-soft px-3 py-2 text-sm">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} disabled={busy} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={busy || needsLogin || !reason} aria-busy={busy} className="btn-primary">
              {busy ? "Sending…" : "Send report"}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}

/** A "Report" button that opens the dialog. Hidden for the material's own uploader. */
export function ReportButton({
  material,
  uploaderId,
  className = "btn-ghost text-muted hover:text-foreground",
  compact = false,
}: {
  material: { id: string; title: string };
  uploaderId: string;
  className?: string;
  compact?: boolean;
}) {
  const { auth } = useAuth();
  const [open, setOpen] = useState(false);
  if (auth.status === "signedIn" && auth.user.id === uploaderId) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={compact ? `Report ${material.title}` : undefined} className={className}>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 21V4m0 0h11l-1.5 3.5L16 11H5" />
        </svg>
        {!compact && "Report"}
      </button>
      {open && <ReportDialog materialId={material.id} materialTitle={material.title} onClose={() => setOpen(false)} />}
    </>
  );
}
