"use client";

import { useState } from "react";
import { notifyMaterialsChanged } from "@/lib/material-events";
import { setMaterialVisibility } from "@/lib/materials";
import { createClient } from "@/lib/supabase/client";
import type { Material, Visibility } from "@/lib/types";
import ConfirmDialog from "./ConfirmDialog";

export const VISIBILITY_INFO: Record<Visibility, { label: string; description: string }> = {
  public: { label: "Public", description: "Anyone can find and study it." },
  private: { label: "Private", description: "Only you can see it." },
};

export function VisibilityIcon({ visibility, className = "h-3.5 w-3.5" }: { visibility: Visibility; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {visibility === "private" ? (
        <>
          <rect x="5" y="10.5" width="14" height="10" rx="2" />
          <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
        </>
      ) : (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M3.5 12h17M12 3.5c2.4 2.3 3.5 5.2 3.5 8.5s-1.1 6.2-3.5 8.5c-2.4-2.3-3.5-5.2-3.5-8.5s1.1-6.2 3.5-8.5z" />
        </>
      )}
    </svg>
  );
}

/** "Public" with a globe, or "Private" with a lock. */
export function VisibilityBadge({ visibility }: { visibility: Visibility }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
        visibility === "private" ? "bg-primary text-on-primary" : "border border-border text-muted"
      }`}
    >
      <VisibilityIcon visibility={visibility} />
      {VISIBILITY_INFO[visibility].label}
    </span>
  );
}

/**
 * Lets the owner switch a material between public and private. Making it public
 * asks for confirmation first; making it private happens at once (it only
 * narrows who can see it).
 */
export function VisibilityToggle({
  material,
  onChanged,
  className = "",
}: {
  material: Pick<Material, "id" | "title" | "visibility">;
  onChanged?: (visibility: Visibility) => void;
  className?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next: Visibility = material.visibility === "public" ? "private" : "public";

  async function apply(visibility: Visibility) {
    await setMaterialVisibility(createClient(), material.id, visibility);
    notifyMaterialsChanged();
    onChanged?.(visibility);
  }

  async function makePrivate() {
    setBusy(true);
    setError(null);
    try {
      await apply("private");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't change the visibility.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => (next === "public" ? setConfirming(true) : makePrivate())}
        disabled={busy}
        aria-label={`Make "${material.title}" ${next}`}
        title={next === "public" ? "Let everyone find and study this" : "Hide this from everyone but you"}
        className={`inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-1.5 text-sm font-medium hover:bg-subtle disabled:opacity-60 ${className}`}
      >
        <VisibilityIcon visibility={next} />
        {busy ? "Saving…" : `Make ${next}`}
      </button>
      {error && (
        <p role="alert" className="basis-full text-xs text-danger">
          {error}
        </p>
      )}
      {confirming && (
        <ConfirmDialog
          title="Make this material public?"
          confirmLabel="Make public"
          busyLabel="Saving…"
          onConfirm={() => apply("public")}
          onClose={() => setConfirming(false)}
        >
          <p>
            <span className="font-medium text-foreground">Everyone will be able to see this.</span> “{material.title}” will
            appear on Browse and in search, and anyone can open its files and use the AI study tools on it.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
