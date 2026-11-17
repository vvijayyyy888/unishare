"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MAX_APPEAL_MESSAGE } from "@/lib/moderation";
import { createClient } from "@/lib/supabase/client";
import type { Material } from "@/lib/types";

/**
 * An uploader asks for a hidden or removed material to be looked at again.
 * Saved straight to the appeals table: its policies only accept an appeal from
 * the material's own uploader, one open appeal per material.
 */
export default function AppealDialog({ material, userId, onClose, onSent }: { material: Material; userId: string; onClose: () => void; onSent?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (message.trim().length < 10) return setError("Please explain in at least a sentence why it should be restored.");
    setBusy(true);
    setError(null);
    const { error } = await createClient().from("appeals").insert({ material_id: material.id, uploader_id: userId, message: message.trim() });
    setBusy(false);
    if (error) {
      setError(
        error.code === "23505"
          ? "You've already appealed this material. A moderator will look at it."
          : /appeals|schema cache/i.test(error.message)
            ? "Appeals need a database update. Run supabase/migrations/add_moderation.sql."
            : "Couldn't send the appeal. Please try again.",
      );
      return;
    }
    setSent(true);
    onSent?.();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      onCancel={(e) => (busy ? e.preventDefault() : onClose())}
      onClick={(e) => e.target === e.currentTarget && !busy && onClose()}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-3xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50"
    >
      {sent ? (
        <div className="p-6 text-center">
          <h2 id={`${id}-title`} className="text-lg font-semibold">
            Appeal sent
          </h2>
          <p className="mt-2 text-sm text-muted">A moderator will review it. You&apos;ll see the outcome here on My uploads.</p>
          <button type="button" onClick={onClose} className="btn-primary mt-6 px-6">
            Done
          </button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4 p-6">
          <div>
            <h2 id={`${id}-title`} className="text-lg font-semibold">
              Appeal
            </h2>
            <p className="mt-1 text-sm text-muted">
              Ask a moderator to look at <span className="font-medium text-foreground">“{material.title}”</span> again. Explain why you have the right to
              share it, or what was misunderstood.
            </p>
          </div>
          <label className="block text-sm">
            <span className="font-medium">Your message</span>
            <textarea value={message} onChange={(e) => setMessage(e.target.value.slice(0, MAX_APPEAL_MESSAGE))} rows={5} className="field mt-1 w-full" autoFocus />
            <span className="mt-1 block text-right text-xs text-muted tabular-nums">
              {message.length}/{MAX_APPEAL_MESSAGE}
            </span>
          </label>
          {error && (
            <p role="alert" className="rounded-xl border-l-4 border-danger-border bg-danger-soft px-3 py-2 text-sm">
              {error}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} disabled={busy} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={busy} aria-busy={busy} className="btn-primary">
              {busy ? "Sending…" : "Send appeal"}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
