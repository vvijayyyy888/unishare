"use client";

import { useEffect, useState } from "react";
import { onSaved, type SavedWhere } from "@/lib/appearance";

/** A section's title, with room on the right for the "Saved" note. */
export function SectionHeader({ id, title, children }: { id: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h2 id={id} className="text-2xl font-semibold tracking-tight">
        {title}
      </h2>
      {children}
    </div>
  );
}

/** A group of rows on a card, with a small title. */
export function SettingsGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6" aria-label={title}>
      <h3 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      <div className="@container panel divide-y divide-border">{children}</div>
    </section>
  );
}

/**
 * One setting: its label with short help underneath on the left, the control on the right (stacked
 * when the card is narrow). `htmlFor` ties the label to a single control; `labelId` lets a group of controls point
 * at it with aria-labelledby.
 */
export function SettingsRow({
  label,
  help,
  htmlFor,
  labelId,
  children,
}: {
  label: string;
  help?: React.ReactNode;
  htmlFor?: string;
  labelId?: string;
  children: React.ReactNode;
}) {
  const Label = htmlFor ? "label" : "p";
  return (
    <div className="grid gap-3 p-4 sm:p-5 @md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] @md:items-center @md:gap-6">
      <div className="min-w-0">
        <Label id={labelId} {...(htmlFor ? { htmlFor } : {})} className="block text-sm font-semibold">
          {label}
        </Label>
        {help && <p className="mt-0.5 text-sm text-muted">{help}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const SAVED_TEXT: Record<SavedWhere, string> = {
  device: "Saved on this device",
  account: "Saved to your account",
  error: "Couldn't save to your account. Kept on this device.",
};

/** A small, polite note after a change is kept. */
export function SavedNote() {
  const [where, setWhere] = useState<SavedWhere | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => onSaved((w) => {
    setWhere(w);
    setTick((t) => t + 1);
  }), []);
  useEffect(() => {
    if (!where) return;
    const timer = window.setTimeout(() => setWhere(null), where === "error" ? 6000 : 2500);
    return () => window.clearTimeout(timer);
  }, [where, tick]);
  return (
    <p role="status" className={`flex items-center gap-1.5 text-sm ${where === "error" ? "text-danger" : "text-muted"}`}>
      {where && (
        <>
          {where !== "error" && (
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 text-success" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          )}
          {SAVED_TEXT[where]}
        </>
      )}
    </p>
  );
}
