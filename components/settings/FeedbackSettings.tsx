"use client";

import Link from "next/link";
import { useState } from "react";
import { characterCount, checkFeedback, FEEDBACK_CATEGORIES, FEEDBACK_MAX, FEEDBACK_MIN, type FeedbackCategory, type FeedbackProblems } from "@/lib/feedback";
import { useAuth } from "../AuthProvider";
import { Alert, Field, fieldProps } from "../auth/AuthUI";
import { SectionHeader } from "./SettingsParts";

/** Settings → Feedback: a short form; the server and the database check it again (and allow 5 a day). */
export default function FeedbackSettings() {
  const { auth } = useAuth();
  const [category, setCategory] = useState<FeedbackCategory | "">("");
  const [message, setMessage] = useState("");
  const [contactOk, setContactOk] = useState(false);
  const [problems, setProblems] = useState<FeedbackProblems>({});
  const [result, setResult] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const length = characterCount(message.trim());

  if (auth.status === "signedOut") {
    return (
      <Alert tone="info">
        Please{" "}
        <Link href="/login?next=/settings/feedback" className="link">
          log in
        </Link>{" "}
        to send feedback.
      </Alert>
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setResult(null);
    const checked = checkFeedback({ category, message, contactOk });
    if (!checked.ok) {
      setProblems(checked.problems);
      document.getElementById(checked.problems.category ? "feedback-category" : "feedback-message")?.focus();
      return;
    }
    setProblems({});
    setBusy(true);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(checked.feedback),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; problems?: FeedbackProblems };
      if (res.ok) {
        setCategory("");
        setMessage("");
        setContactOk(false);
        setResult({ tone: "success", text: "Thanks, we read every message." });
      } else if (body.problems) setProblems(body.problems);
      else setResult({ tone: "error", text: body.error ?? "Your message couldn't be sent. Please try again." });
    } catch {
      setResult({ tone: "error", text: "Your message couldn't be sent. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="feedback-title">
      <SectionHeader id="feedback-title" title="Feedback" />
      <p className="mt-1 text-sm text-muted">Found a bug or have an idea? Tell us. We read every message.</p>

      <form onSubmit={onSubmit} noValidate className="panel mt-6 space-y-5 p-4 sm:p-5">
        <Field id="feedback-category" label="What is it about?" error={problems.category}>
          <select {...fieldProps("feedback-category", problems.category)} value={category} onChange={(e) => setCategory(e.target.value as FeedbackCategory)}>
            <option value="" disabled>
              Choose…
            </option>
            {FEEDBACK_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>

        {category === "content" && (
          <p className="rounded-xl bg-subtle px-4 py-3 text-sm">
            A problem with a material? Open it and choose <strong>Report</strong> so it reaches the moderators (see{" "}
            <Link href="/rules#reports" className="link">
              how reporting works
            </Link>
            ). For copyright, see{" "}
            <Link href="/copyright" className="link">
              Copyright and takedowns
            </Link>
            .
          </p>
        )}

        <Field id="feedback-message" label="Your message" error={problems.message} hint={`Between ${FEEDBACK_MIN} and ${FEEDBACK_MAX.toLocaleString("en")} characters.`}>
          <textarea
            {...fieldProps("feedback-message", problems.message, "hint")}
            rows={6}
            maxLength={FEEDBACK_MAX + 200}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className={`field min-h-32 resize-y ${problems.message ? "border-danger-border" : ""}`}
          />
        </Field>
        <p className={`-mt-3 text-right text-xs ${length > FEEDBACK_MAX ? "font-semibold text-danger" : "text-muted"}`} aria-live="polite">
          {length.toLocaleString("en")} / {FEEDBACK_MAX.toLocaleString("en")}
        </p>

        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" checked={contactOk} onChange={(e) => setContactOk(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-primary" />
          <span>
            Include my email so you can reply
            <span className="block text-xs text-muted">{auth.status === "signedIn" ? auth.user.email : ""}</span>
          </span>
        </label>

        <div className="flex justify-end">
          <button type="submit" disabled={busy || auth.status !== "signedIn"} className="btn-primary px-5 py-2.5">
            {busy ? "Sending…" : "Send feedback"}
          </button>
        </div>
        {result && <Alert tone={result.tone}>{result.text}</Alert>}
      </form>
    </section>
  );
}
