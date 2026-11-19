"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { earlyAccessText as t } from "@/lib/landing";

type Status = { kind: "saving" } | { kind: "done" } | { kind: "error"; message: string };

/**
 * Records interest in the Pro plan (POST /api/plan-interest) and says so. Only
 * ?plan=pro has a list; other values are ignored. Errors show inline, with a retry.
 */
export default function EarlyAccess() {
  const plan = useSearchParams().get("plan");
  const known = plan === "pro";
  const [status, setStatus] = useState<Status>({ kind: "saving" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!known) return;
    let cancelled = false;
    fetch("/api/plan-interest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan }) })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (cancelled) return;
        setStatus(res.ok ? { kind: "done" } : { kind: "error", message: data.error ?? "Something went wrong. Please try again." });
      })
      .catch(() => {
        if (!cancelled) setStatus({ kind: "error", message: "We couldn't reach UniShare. Check your connection and try again." });
      });
    return () => {
      cancelled = true;
    };
  }, [known, plan, attempt]);

  const card = "mx-auto max-w-lg rounded-3xl border border-border bg-card px-6 py-10 text-center sm:px-10";
  const toBrowse = (
    <Link href="/browse" className="btn-primary mt-6">
      {t.continue}
    </Link>
  );

  if (!known) {
    return (
      <section className={card}>
        <h1 className="text-2xl font-semibold tracking-tight">{t.unknownTitle}</h1>
        <p className="mt-2 text-sm text-muted">{t.unknownText}</p>
        {toBrowse}
      </section>
    );
  }

  return (
    <section className={card} aria-live="polite">
      {status.kind === "saving" && <p className="text-sm text-muted">{t.saving}</p>}
      {status.kind === "done" && (
        <>
          <span aria-hidden="true" className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-primary text-on-primary">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          </span>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight">{t.doneTitle}</h1>
          <p className="mt-2 text-sm text-muted">{t.doneText}</p>
          {toBrowse}
        </>
      )}
      {status.kind === "error" && (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">{t.errorTitle}</h1>
          <p role="alert" className="mt-3 rounded-xl border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger">
            {status.message}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setStatus({ kind: "saving" });
                setAttempt((a) => a + 1);
              }}
            >
              {t.retry}
            </button>
            <Link href="/browse" className="btn-secondary">
              {t.continue}
            </Link>
          </div>
        </>
      )}
    </section>
  );
}
