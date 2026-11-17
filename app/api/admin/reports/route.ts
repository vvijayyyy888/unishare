import { REPORT_REASONS } from "@/lib/moderation";
import { json, notFound, requireAdmin } from "@/lib/moderation-server";
import type { ReportReason, ReportStatus } from "@/lib/supabase/database.types";

const STATUSES: ReportStatus[] = ["open", "reviewing", "actioned", "dismissed"];

/**
 * The admin report queue, newest first, with filters (?status=open&reason=spam&from=2026-01-01&to=2026-12-31).
 * Also returns uploaders flagged for review (3+ strikes) and the number of open appeals.
 * Admins only; everyone else gets 404.
 */
export async function GET(request: Request) {
  const ctx = await requireAdmin();
  if (!ctx) return notFound();
  const { admin } = ctx;
  const params = new URL(request.url).searchParams;
  const status = params.get("status");
  const reason = params.get("reason");
  const from = params.get("from");
  const to = params.get("to");

  let query = admin
    .from("reports")
    .select("id, material_id, reporter_id, reason, details, contact_email, status, created_at, material:materials(id, title, uploader_id, moderation_status, visibility)")
    .order("created_at", { ascending: false })
    .limit(200);
  if (status && STATUSES.includes(status as ReportStatus)) query = query.eq("status", status as ReportStatus);
  if (reason && REPORT_REASONS.some((r) => r.id === reason)) query = query.eq("reason", reason as ReportReason);
  if (from && !Number.isNaN(Date.parse(from))) query = query.gte("created_at", new Date(from).toISOString());
  if (to && !Number.isNaN(Date.parse(to))) query = query.lt("created_at", new Date(Date.parse(to) + 24 * 60 * 60 * 1000).toISOString());

  const [{ data: reports, error }, { data: review }, { count: openAppeals }] = await Promise.all([
    query,
    admin.from("profiles").select("id, full_name, upload_strikes, uploads_blocked").eq("needs_review", true).limit(50),
    admin.from("appeals").select("id", { count: "exact", head: true }).eq("status", "open"),
  ]);
  if (error) {
    console.error("[admin] reports query failed", error);
    return json({ error: /reports|schema cache/i.test(error.message) ? "Run supabase/migrations/add_moderation.sql first." : "Couldn't load reports." }, 500);
  }

  // Reporter names (admins only; uploaders never see them).
  const reporterIds = [...new Set((reports ?? []).flatMap((r) => (r.reporter_id ? [r.reporter_id] : [])))];
  const { data: reporters } = reporterIds.length
    ? await admin.from("profiles").select("id, full_name, reports_ignored").in("id", reporterIds)
    : { data: [] };
  const byId = new Map((reporters ?? []).map((p) => [p.id, p]));

  return json({
    reports: (reports ?? []).map((r) => ({
      ...r,
      reporter: r.reporter_id ? { id: r.reporter_id, name: byId.get(r.reporter_id)?.full_name ?? "Unknown", ignored: !!byId.get(r.reporter_id)?.reports_ignored } : null,
    })),
    review: review ?? [],
    openAppeals: openAppeals ?? 0,
  });
}
