"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, type ReactNode } from "react";
import { resetTimeLabel, useAiUsage } from "@/lib/ai-usage";

/**
 * The top of every study tool tab: what it does, its options, and the one
 * button that calls the AI. Shows the uses left today, a Cancel button while
 * generating, and a clear message when the daily limit is reached.
 */
export default function GenerateBar({
  description,
  children,
  action,
  running,
  runningLabel = "Generating…",
  saved,
  checking,
  loginRequired,
  onGenerate,
  onCancel,
}: {
  description: ReactNode;
  /** The tool's options. */
  children?: ReactNode;
  /** What the button will do. */
  action: "generate" | "regenerate" | "changed";
  running: boolean;
  runningLabel?: string;
  /** The result on screen is a saved one (no AI call was made for it). */
  saved?: boolean;
  /** Looking up a saved result. */
  checking?: boolean;
  loginRequired?: boolean;
  onGenerate: () => void;
  onCancel: () => void;
}) {
  const usage = useAiUsage();
  const pathname = usePathname();
  const signedOut = loginRequired || usage?.signedIn === false;
  const limitReached = usage?.remaining === 0;
  const label = action === "regenerate" ? "Regenerate" : action === "changed" ? "Generate with these settings" : "Generate";

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-background p-4 sm:p-5">
      <p className="text-sm leading-relaxed text-muted">{description}</p>
      {children && <div className="space-y-3">{children}</div>}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {signedOut ? (
          <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="btn-primary px-5 py-2">
            Log in to generate
          </Link>
        ) : (
          <button
            type="button"
            onClick={onGenerate}
            disabled={running || limitReached}
            aria-busy={running}
            className={action === "regenerate" ? "btn-secondary px-5 py-2" : "btn-primary px-5 py-2"}
          >
            {running ? (
              <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : (
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                {action === "regenerate" ? <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /> : <path d="m12 3 1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" />}
              </svg>
            )}
            {running ? runningLabel : label}
          </button>
        )}
        {running && (
          <button type="button" onClick={onCancel} className="btn-ghost px-4 py-2">
            Cancel
          </button>
        )}
        {saved && !running && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-subtle px-3 py-1 text-xs font-medium">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 21 12 16l-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
            </svg>
            Saved result
          </span>
        )}
        {checking && !running && <span className="text-xs text-muted">Checking for a saved result…</span>}
        {!signedOut && usage?.limit !== undefined && (
          <span className="ml-auto text-xs tabular-nums text-muted" title="AI uses are shared by all study tools and the tutor">
            {usage.remaining} of {usage.limit} AI uses left today
          </span>
        )}
      </div>

      {limitReached && !signedOut && (
        <p role="status" className="rounded-xl border-l-4 border-danger-border bg-danger-soft px-3 py-2 text-sm">
          You&apos;ve used all {usage?.limit} AI uses for today. They reset {resetTimeLabel(usage?.resetsAt)}. Saved results still open as usual.
        </p>
      )}
    </section>
  );
}

/** A small segmented choice (radio buttons that look like pills). */
export function Choice<T extends string | number>({
  legend,
  value,
  options,
  onChange,
  disabled,
}: {
  legend: string;
  value: T;
  options: readonly { id: T; label: string; hint?: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const name = useId();
  return (
    <fieldset disabled={disabled} className="flex flex-wrap items-center gap-1.5">
      <legend className="mb-1.5 w-full text-xs font-semibold uppercase tracking-wider text-muted">{legend}</legend>
      {options.map((o) => (
        <label
          key={String(o.id)}
          title={o.hint}
          className={`cursor-pointer rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-foreground ${
            value === o.id ? "bg-primary text-on-primary" : "bg-secondary text-on-secondary hover:bg-secondary-hover"
          } ${disabled ? "cursor-default opacity-60" : ""}`}
        >
          <input type="radio" name={name} checked={value === o.id} onChange={() => onChange(o.id)} className="sr-only" />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}
