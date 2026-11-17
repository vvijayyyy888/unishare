"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatDate } from "@/lib/format";
import { notifyMaterialsChanged } from "@/lib/material-events";
import { materialFileUrl } from "@/lib/materials";
import {
  APPEAL_STATUS_LABEL,
  MAX_ADMIN_NOTE,
  reasonLabel,
  REPORT_REASONS,
  REPORT_STATUS_LABEL,
  STRIKES_FOR_REVIEW,
  type AdminAction,
  type AppealStatus,
  type ModerationStatus,
  type ReportReason,
  type ReportStatus,
} from "@/lib/moderation";
import type { Material, MaterialFile } from "@/lib/types";
import { ModerationBadge } from "../Badges";
import FileViewer from "../FileViewer";

// ---- What the admin routes return ----

interface QueueReport {
  id: string;
  material_id: string;
  reason: ReportReason;
  details: string;
  status: ReportStatus;
  created_at: string;
  material: { id: string; title: string; uploader_id: string; moderation_status: ModerationStatus; visibility: string } | null;
  reporter: { id: string; name: string; ignored: boolean } | null;
}

interface Queue {
  reports: QueueReport[];
  review: { id: string; full_name: string; upload_strikes: number; uploads_blocked: boolean }[];
  openAppeals: number;
}

interface Detail {
  report: {
    id: string;
    reason: ReportReason;
    details: string;
    status: ReportStatus;
    created_at: string;
    reporter_id: string | null;
    rights_holder_name: string | null;
    contact_email: string | null;
    original_work: string | null;
    resolution_note: string | null;
  };
  material: Material | null;
  files: MaterialFile[];
  otherReports: { id: string; reason: ReportReason; status: ReportStatus; created_at: string; reporter_id: string | null; details: string }[];
  actions: { id: string; action: string; note: string; admin_id: string | null; created_at: string }[];
  uploader: { id: string; full_name: string; email: string | null; upload_strikes: number; uploads_blocked: boolean; needs_review: boolean } | null;
  uploaderMaterials: { id: string; title: string; moderation_status: ModerationStatus; moderated_at: string | null }[];
  reporter: { id: string; full_name: string; email: string | null; reports_ignored: boolean; reportCount: number } | null;
}

interface Appeal {
  id: string;
  material_id: string;
  message: string;
  status: AppealStatus;
  created_at: string;
  resolution_note: string | null;
  material: { id: string; title: string; moderation_status: ModerationStatus; moderation_reason: string | null } | null;
  uploader: { id: string; full_name: string; upload_strikes: number } | null;
}

const STATUSES: ReportStatus[] = ["open", "reviewing", "actioned", "dismissed"];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) }, cache: "no-store" });
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) throw new Error(data?.error ?? `Request failed (${res.status}).`);
  return data as T;
}

/** The moderation queue: reports with filters, a detail view with the material's preview, actions, and appeals. */
export default function AdminReports() {
  const router = useRouter();
  const [tab, setTab] = useState<"reports" | "appeals">("reports");
  const [filters, setFilters] = useState({ status: "open", reason: "", from: "", to: "" });
  const [queue, setQueue] = useState<Queue | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Bumped to reload the queue after an action. */
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v) params.set(k, v);
    api<Queue>(`/api/admin/reports?${params}`)
      .then((q) => {
        if (cancelled) return;
        setQueue(q);
        setError(null);
      })
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : "Couldn't load the queue."));
    return () => {
      cancelled = true;
    };
  }, [filters, version]);

  /** After any change: the queue, the detail, the lists everywhere, and server-rendered pages. */
  function changed() {
    setVersion((v) => v + 1);
    notifyMaterialsChanged();
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Moderation</h1>
          <p className="mt-1 text-sm text-muted">Reports, appeals and uploader strikes. Every action is written to the audit log.</p>
        </div>
        <div role="tablist" aria-label="Moderation" className="grid grid-cols-2 gap-1 rounded-full bg-subtle p-1">
          {(["reports", "appeals"] as const).map((t) => (
            <button
              key={t}
              role="tab"
              type="button"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold ${tab === t ? "bg-card shadow-sm" : "text-muted hover:text-foreground"}`}
            >
              {t === "reports" ? "Reports" : `Appeals${queue?.openAppeals ? ` (${queue.openAppeals})` : ""}`}
            </button>
          ))}
        </div>
      </header>

      {queue && queue.review.length > 0 && (
        <div role="status" className="rounded-2xl border-l-4 border-danger-border bg-danger-soft px-4 py-3 text-sm">
          <p className="font-semibold">
            {queue.review.length} {queue.review.length === 1 ? "account needs" : "accounts need"} review ({STRIKES_FOR_REVIEW}+ strikes):
          </p>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {queue.review.map((u) => (
              <li key={u.id}>
                {u.full_name || "Unnamed"} · {u.upload_strikes} strikes{u.uploads_blocked ? " · uploads blocked" : ""}
                <UploaderButtons userId={u.id} blocked={u.uploads_blocked} onDone={changed} compact />
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-2xl border-l-4 border-danger-border bg-danger-soft px-4 py-3 text-sm">
          {error}
        </p>
      )}

      {tab === "appeals" ? (
        <Appeals onChanged={changed} />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3 text-sm">
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-wider text-muted">Status</span>
              <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className="field mt-1">
                <option value="">All</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {REPORT_STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-wider text-muted">Reason</span>
              <select value={filters.reason} onChange={(e) => setFilters({ ...filters, reason: e.target.value })} className="field mt-1">
                <option value="">All</option>
                {REPORT_REASONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-wider text-muted">From</span>
              <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} className="field mt-1" />
            </label>
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-wider text-muted">To</span>
              <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} className="field mt-1" />
            </label>
            <p className="ml-auto text-muted" aria-live="polite">
              {queue ? `${queue.reports.length} ${queue.reports.length === 1 ? "report" : "reports"}` : "Loading…"}
            </p>
          </div>

          <div className="grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
            <ul className={`space-y-2 ${selected ? "hidden lg:block" : ""}`} aria-label="Reports">
              {queue?.reports.length === 0 && <li className="rounded-2xl border border-dashed border-field-border px-4 py-10 text-center text-sm text-muted">No reports match.</li>}
              {queue?.reports.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(r.id)}
                    aria-current={selected === r.id ? "true" : undefined}
                    className={`w-full rounded-2xl border p-3 text-left text-sm hover:bg-subtle ${selected === r.id ? "border-foreground bg-subtle" : "border-border"}`}
                  >
                    <p className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{reasonLabel(r.reason)}</span>
                      <span className="text-xs text-muted">{formatDate(r.created_at)}</span>
                    </p>
                    <p className="mt-1 truncate" title={r.material?.title}>
                      {r.material?.title ?? "(material deleted)"}
                    </p>
                    <p className="mt-1 flex flex-wrap gap-1.5 text-xs text-muted">
                      <span className="rounded-full border border-border px-2">{REPORT_STATUS_LABEL[r.status]}</span>
                      {r.material && r.material.moderation_status !== "active" && <ModerationBadge status={r.material.moderation_status} />}
                      <span>by {r.reporter ? r.reporter.name : "a visitor"}</span>
                    </p>
                  </button>
                </li>
              ))}
            </ul>
            <div className={selected ? "" : "hidden lg:block"}>
              {selected ? (
                <ReportDetail key={selected} id={selected} onBack={() => setSelected(null)} onChanged={changed} />
              ) : (
                <p className="rounded-2xl border border-dashed border-field-border px-4 py-16 text-center text-sm text-muted">Choose a report to review it.</p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ReportDetail({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<AdminAction | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api<Detail>(`/api/admin/reports/${id}`)
      .then((d) => !cancelled && setDetail(d))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : "Couldn't load the report."));
    return () => {
      cancelled = true;
    };
  }, [id, version]);

  async function act(action: AdminAction, extra: { userId?: string } = {}) {
    if (!detail) return;
    setBusy(action);
    setDone(null);
    setError(null);
    try {
      await api("/api/admin/moderate", {
        method: "POST",
        body: JSON.stringify({ action, reportId: detail.report.id, materialId: detail.material?.id, note, ...extra }),
      });
      setDone(`Done: ${action.replace(/_/g, " ")}.`);
      setNote("");
      setVersion((v) => v + 1);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The action failed.");
    } finally {
      setBusy(null);
    }
  }

  if (error && !detail) return <p role="alert" className="text-sm text-danger">{error}</p>;
  if (!detail) return <p className="text-sm text-muted">Loading…</p>;
  const { report, material, files, uploader, reporter } = detail;
  const open = report.status === "open" || report.status === "reviewing";
  const btn = (action: AdminAction, label: string, tone: "primary" | "secondary" | "danger" = "secondary", extra?: { userId?: string }) => (
    <button
      key={action + (extra?.userId ?? "")}
      type="button"
      onClick={() => act(action, extra)}
      disabled={!!busy}
      className={
        tone === "danger"
          ? "rounded-full border border-danger-border px-4 py-1.5 text-sm font-medium text-danger hover:bg-danger-soft disabled:opacity-60"
          : tone === "primary"
            ? "btn-primary px-4 py-1.5 text-sm"
            : "btn-secondary px-4 py-1.5 text-sm"
      }
    >
      {busy === action ? "Saving…" : label}
    </button>
  );

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="btn-ghost -ml-3 lg:hidden">
        ← Back to the queue
      </button>

      <section className="panel space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Report · {REPORT_STATUS_LABEL[report.status]}</p>
            <h2 className="text-lg font-semibold">{reasonLabel(report.reason)}</h2>
            <p className="text-xs text-muted">{formatDate(report.created_at)}</p>
          </div>
          {material && (
            <Link href={`/materials/${material.id}`} target="_blank" className="btn-secondary px-4 py-1.5 text-sm">
              Open material ↗
            </Link>
          )}
        </div>
        {report.details && <p className="whitespace-pre-line rounded-xl bg-subtle px-3 py-2 text-sm">{report.details}</p>}
        {report.reason === "copyright" && (
          <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-muted">Rights holder</dt>
            <dd>{report.rights_holder_name}</dd>
            <dt className="text-muted">Contact</dt>
            <dd>
              <a href={`mailto:${report.contact_email}`} className="link">
                {report.contact_email}
              </a>
            </dd>
            <dt className="text-muted">Original work</dt>
            <dd className="whitespace-pre-line">{report.original_work}</dd>
          </dl>
        )}
        <p className="text-sm">
          <span className="text-muted">Reported by </span>
          {reporter ? (
            <>
              {reporter.full_name || "Unnamed"} {reporter.email && <span className="text-muted">({reporter.email})</span>} · {reporter.reportCount} reports in total
              {reporter.reports_ignored && <span className="ml-1 rounded-full bg-danger-soft px-2 text-xs text-danger">marked abusive</span>}
            </>
          ) : (
            <>a visitor (not logged in){report.contact_email && `, ${report.contact_email}`}</>
          )}
        </p>
        {report.resolution_note && <p className="text-sm text-muted">Resolution note: {report.resolution_note}</p>}
      </section>

      {material ? (
        <section className="panel space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold">{material.title}</h3>
            <ModerationBadge status={material.moderationStatus} showActive />
            <span className="text-xs text-muted">{material.visibility}</span>
          </div>
          <p className="text-sm text-muted">
            {material.course && `${material.course} · `}
            {material.sector} · {material.materialType} · uploaded {formatDate(material.uploadedAt)}
          </p>
          <p className="text-sm">{material.description}</p>
          <div className="h-[28rem] overflow-hidden rounded-2xl border border-border">
            <FileViewer files={viewerFiles(material, files)} materialId={material.id} />
          </div>
        </section>
      ) : (
        <p className="rounded-2xl border border-dashed border-field-border px-4 py-6 text-center text-sm text-muted">This material was deleted.</p>
      )}

      <section className="panel space-y-3 p-4">
        <h3 className="text-base font-semibold">Actions</h3>
        <label className="block text-sm">
          <span className="font-medium">Note</span> <span className="text-muted">(saved to the audit log; the uploader never sees it)</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, MAX_ADMIN_NOTE))} rows={2} className="field mt-1 w-full" />
        </label>
        <div className="flex flex-wrap gap-2">
          {open && btn("dismiss", "Dismiss report")}
          {material && material.moderationStatus !== "hidden" && btn("hide", "Hide")}
          {material && material.moderationStatus !== "removed" && btn("remove", "Remove", "danger")}
          {material && material.moderationStatus !== "active" && btn("restore", "Restore", "primary")}
          {uploader && btn("strike", `Add strike to uploader (${uploader.upload_strikes})`, "danger", { userId: uploader.id })}
          {uploader && (uploader.uploads_blocked ? btn("unblock_uploads", "Unblock uploads", "secondary", { userId: uploader.id }) : btn("block_uploads", "Block uploads", "danger", { userId: uploader.id }))}
          {reporter && (reporter.reports_ignored ? btn("unmark_abusive", "Reporter: count reports again") : btn("mark_abusive", "Mark reporter as abusive"))}
        </div>
        {done && (
          <p role="status" className="text-sm text-success">
            {done}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </section>

      {uploader && (
        <section className="panel space-y-2 p-4 text-sm">
          <h3 className="text-base font-semibold">Uploader</h3>
          <p>
            {uploader.full_name || "Unnamed"} {uploader.email && <span className="text-muted">({uploader.email})</span>} · {uploader.upload_strikes} strikes
            {uploader.uploads_blocked && <span className="ml-1 rounded-full bg-danger-soft px-2 text-xs text-danger">uploads blocked</span>}
            {uploader.needs_review && <span className="ml-1 rounded-full bg-danger-soft px-2 text-xs text-danger">needs review</span>}
          </p>
          {detail.uploaderMaterials.length > 0 && (
            <>
              <p className="text-muted">Other moderated materials:</p>
              <ul className="list-disc pl-5">
                {detail.uploaderMaterials
                  .filter((m) => m.id !== material?.id)
                  .map((m) => (
                    <li key={m.id}>
                      <Link href={`/materials/${m.id}`} target="_blank" className="link">
                        {m.title}
                      </Link>{" "}
                      <ModerationBadge status={m.moderation_status} />
                    </li>
                  ))}
              </ul>
            </>
          )}
        </section>
      )}

      {(detail.otherReports.length > 0 || detail.actions.length > 0) && (
        <section className="panel space-y-3 p-4 text-sm">
          <h3 className="text-base font-semibold">History for this material</h3>
          {detail.otherReports.length > 0 && (
            <ul className="space-y-1">
              {detail.otherReports.map((r) => (
                <li key={r.id} className="flex flex-wrap gap-x-2">
                  <span className="text-muted">{formatDate(r.created_at)}</span>
                  <span>
                    {reasonLabel(r.reason)} · {REPORT_STATUS_LABEL[r.status]}
                  </span>
                  {r.details && <span className="text-muted">— {r.details.slice(0, 120)}</span>}
                </li>
              ))}
            </ul>
          )}
          {detail.actions.length > 0 && (
            <ul className="space-y-1 border-t border-border pt-2">
              {detail.actions.map((a) => (
                <li key={a.id} className="flex flex-wrap gap-x-2">
                  <span className="text-muted">{formatDate(a.created_at)}</span>
                  <span className="font-medium">{a.action.replace(/_/g, " ")}</span>
                  <span className="text-muted">{a.admin_id ? "by an admin" : "automatic"}</span>
                  {a.note && <span>— {a.note}</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

/** Block / unblock buttons for the "needs review" banner. */
function UploaderButtons({ userId, blocked, onDone, compact }: { userId: string; blocked: boolean; onDone: () => void; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  async function toggle() {
    setBusy(true);
    try {
      await api("/api/admin/moderate", { method: "POST", body: JSON.stringify({ action: blocked ? "unblock_uploads" : "block_uploads", userId }) });
      onDone();
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" onClick={toggle} disabled={busy} className={`ml-2 rounded-full border border-border px-2.5 py-0.5 text-xs font-semibold hover:bg-card ${compact ? "" : "text-sm"}`}>
      {busy ? "Saving…" : blocked ? "Unblock uploads" : "Block uploads"}
    </button>
  );
}

function Appeals({ onChanged }: { onChanged: () => void }) {
  const [status, setStatus] = useState("open");
  const [appeals, setAppeals] = useState<Appeal[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api<{ appeals: Appeal[] }>(`/api/admin/appeals?status=${status}`)
      .then((d) => !cancelled && setAppeals(d.appeals))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : "Couldn't load appeals."));
    return () => {
      cancelled = true;
    };
  }, [status, version]);

  async function decide(appeal: Appeal, decision: "approve" | "reject") {
    setBusy(appeal.id);
    setError(null);
    try {
      await api("/api/admin/appeals", { method: "POST", body: JSON.stringify({ appealId: appeal.id, decision, note: notes[appeal.id] ?? "" }) });
      setVersion((v) => v + 1);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The decision failed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <label className="block text-sm">
        <span className="block text-xs font-semibold uppercase tracking-wider text-muted">Status</span>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="field mt-1">
          {(["open", "approved", "rejected", "all"] as const).map((s) => (
            <option key={s} value={s}>
              {s === "all" ? "All" : APPEAL_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {appeals?.length === 0 && <p className="rounded-2xl border border-dashed border-field-border px-4 py-10 text-center text-sm text-muted">No appeals.</p>}
      <ul className="space-y-3">
        {appeals?.map((a) => (
          <li key={a.id} className="panel space-y-3 p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p>
                <span className="font-semibold">{a.material?.title ?? "(material deleted)"}</span>{" "}
                {a.material && <ModerationBadge status={a.material.moderation_status} showActive />}
              </p>
              <p className="text-xs text-muted">
                {formatDate(a.created_at)} · {APPEAL_STATUS_LABEL[a.status]}
              </p>
            </div>
            <p className="text-muted">
              From {a.uploader?.full_name || "Unnamed"} ({a.uploader?.upload_strikes ?? 0} strikes)
              {a.material?.moderation_reason && <> · Reason shown to them: {a.material.moderation_reason}</>}
            </p>
            <p className="whitespace-pre-line rounded-xl bg-subtle px-3 py-2">{a.message}</p>
            {a.material && (
              <Link href={`/materials/${a.material.id}`} target="_blank" className="link">
                Open material ↗
              </Link>
            )}
            {a.status === "open" ? (
              <div className="space-y-2">
                <textarea
                  value={notes[a.id] ?? ""}
                  onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value.slice(0, MAX_ADMIN_NOTE) })}
                  rows={2}
                  placeholder="Note for the audit log (optional)"
                  className="field w-full"
                />
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => decide(a, "approve")} disabled={!!busy} className="btn-primary px-4 py-1.5 text-sm">
                    {busy === a.id ? "Saving…" : "Approve (restore)"}
                  </button>
                  <button type="button" onClick={() => decide(a, "reject")} disabled={!!busy} className="btn-secondary px-4 py-1.5 text-sm">
                    Reject
                  </button>
                </div>
              </div>
            ) : (
              a.resolution_note && <p className="text-muted">Note: {a.resolution_note}</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Materials from before multi-file uploads have no file rows: show their one original. */
function viewerFiles(material: Material, files: MaterialFile[]): MaterialFile[] {
  if (files.length) return files;
  return [
    {
      id: "original",
      name: material.fileName,
      type: material.fileType === "zip" ? "txt" : material.fileType,
      path: material.filePath,
      sizeBytes: material.sizeBytes,
      url: materialFileUrl(material.id),
      text: material.content,
    },
  ];
}
