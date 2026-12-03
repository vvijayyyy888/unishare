import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { FEEDBACK_CATEGORIES } from "@/lib/feedback";
import { formatDate } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Feedback · UniShare" };

/** Feedback from Settings → Feedback, newest first, read-only. Admins only: everyone else gets the normal 404 page. */
export default function AdminFeedbackPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-3xl font-semibold tracking-tight">Feedback</h1>
      <p className="mt-1 text-sm text-muted">The latest 200 messages. Read-only.</p>
      <Suspense fallback={<p className="mt-6 text-sm text-muted">Loading…</p>}>
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  await connection();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) notFound();
  // is_admin() reads the caller's own profile with the database's rights; the client can't fake it.
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (isAdmin !== true) notFound();

  // Admins read feedback with their own session (the "Admins read feedback" policy).
  const { data: rows, error } = await supabase
    .from("feedback")
    .select("id, user_id, category, message, contact_ok, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return <p className="mt-6 text-sm text-danger">Feedback couldn&apos;t be loaded. Has add_settings_feedback.sql been run?</p>;
  if (!rows?.length) return <p className="mt-6 text-sm text-muted">No feedback yet.</p>;

  // Email addresses only for senders who asked for a reply (looked up with the service role, on the server).
  const emails = new Map<string, string>();
  const admin = createAdminClient();
  if (admin) {
    for (const id of new Set(rows.filter((r) => r.contact_ok).map((r) => r.user_id))) {
      const { data } = await admin.auth.admin.getUserById(id);
      if (data.user?.email) emails.set(id, data.user.email);
    }
  }
  const label = (id: string) => FEEDBACK_CATEGORIES.find((c) => c.id === id)?.label ?? id;

  return (
    <ul className="mt-6 space-y-3">
      {rows.map((r) => (
        <li key={r.id} className="panel p-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span className="rounded-full bg-subtle px-2 py-0.5 font-semibold text-foreground">{label(r.category)}</span>
            <time dateTime={r.created_at}>{formatDate(r.created_at)}</time>
            <span>{r.contact_ok ? (emails.get(r.user_id) ?? "Reply welcome (email not found)") : "No reply wanted"}</span>
          </div>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm">{r.message}</p>
        </li>
      ))}
    </ul>
  );
}
