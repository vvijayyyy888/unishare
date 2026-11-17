import "server-only";
import { createHash } from "node:crypto";
import { MODERATION_NOTICE, STRIKES_FOR_REVIEW, type ModerationStatus } from "./moderation";
import { createAdminClient } from "./supabase/admin";
import type { ModerationAction } from "./supabase/database.types";
import { createClient } from "./supabase/server";

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** Admin routes answer 404 to everyone else, so they don't reveal that they exist. */
export const notFound = () => json({ error: "Not found." }, 404);

/**
 * The signed-in user, if they're an admin (checked on the server, with the
 * database's own is_admin(), never trusting the client), plus a service-role
 * client for the changes. Null for everyone else.
 */
export async function requireAdmin(): Promise<{ adminId: string; admin: Admin; supabase: Awaited<ReturnType<typeof createClient>> } | null> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data: isAdmin, error } = await supabase.rpc("is_admin");
  if (error || isAdmin !== true) return null;
  const admin = createAdminClient();
  if (!admin) {
    console.error("[moderation] SUPABASE_SERVICE_ROLE_KEY is not set; admin actions can't be saved.");
    return null;
  }
  return { adminId: auth.user.id, admin, supabase };
}

/** Write one entry to the audit log. */
export async function logAction(
  admin: Admin,
  entry: { action: ModerationAction; materialId?: string | null; reportId?: string | null; targetUser?: string | null; adminId: string | null; note?: string },
) {
  const { error } = await admin.from("moderation_actions").insert({
    action: entry.action,
    material_id: entry.materialId ?? null,
    report_id: entry.reportId ?? null,
    target_user: entry.targetUser ?? null,
    admin_id: entry.adminId,
    note: (entry.note ?? "").slice(0, 2000),
  });
  if (error) console.error("[moderation] couldn't write the audit log", error);
}

/**
 * Change a material's moderation status and tell its uploader. `reason` is
 * what the uploader sees: keep it generic, never who reported it.
 */
export async function setModerationStatus(admin: Admin, materialId: string, status: ModerationStatus, reason: string | null) {
  const { data, error } = await admin
    .from("materials")
    .update({ moderation_status: status, moderation_reason: status === "active" ? null : reason, moderated_at: new Date().toISOString() })
    .eq("id", materialId)
    .select("id, title, uploader_id")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  await notifyUploader(admin, data.uploader_id, {
    materialId: data.id,
    title: data.title,
    status,
    reason,
  });
  return data;
}

/** Add a strike; at STRIKES_FOR_REVIEW the account is flagged for an admin to review. */
export async function addStrike(admin: Admin, userId: string) {
  const { data } = await admin.from("profiles").select("upload_strikes").eq("id", userId).maybeSingle();
  const strikes = (data?.upload_strikes ?? 0) + 1;
  const { error } = await admin
    .from("profiles")
    .update({ upload_strikes: strikes, ...(strikes >= STRIKES_FOR_REVIEW ? { needs_review: true } : {}) })
    .eq("id", userId);
  if (error) throw error;
  return strikes;
}

/**
 * Tell an uploader that their material's status changed.
 *
 * TODO(email): this only logs for now. The uploader also sees an in-app notice
 * (a badge and message on My uploads and on the material page). To send email:
 *   1. Pick a provider (e.g. Resend, Postmark, SendGrid) and add its API key as
 *      a server-only env variable (no NEXT_PUBLIC_ prefix).
 *   2. Look up the address with admin.auth.admin.getUserById(userId) → user.email.
 *   3. Send `subject` and `text` below with the provider's SDK or HTTP API.
 * Keep the wording generic: never include who reported the material.
 */
export async function notifyUploader(
  admin: Admin,
  userId: string,
  change: { materialId: string; title: string; status: ModerationStatus; reason: string | null },
) {
  const subject =
    change.status === "active" ? `Your material "${change.title}" is visible again` : `Your material "${change.title}" was ${change.status === "hidden" ? "hidden" : "removed"}`;
  const text =
    change.status === "active"
      ? "A moderator reviewed it and it's visible to everyone again."
      : `${MODERATION_NOTICE[change.status].text}${change.reason ? `\n\nReason: ${change.reason}` : ""}\n\nYou can appeal from My uploads.`;
  console.info(`[notify] to user ${userId}: ${subject}\n${text}`);
  void admin; // used once email is connected (see TODO above)
}

/**
 * A salted hash of the request's IP address (for rate limits and duplicate
 * logged-out reports). The IP itself is never stored.
 */
export function ipHash(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || request.headers.get("x-real-ip") || "unknown";
  const salt = process.env.REPORT_IP_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || "unishare";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}
