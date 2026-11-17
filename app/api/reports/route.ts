import { z } from "zod";
import { getMaterial } from "@/lib/materials";
import {
  ANONYMOUS_REASONS,
  AUTO_HIDE_REPORTS,
  looksLikeEmail,
  MAX_REPORT_DETAILS,
  MODERATION_REASONS,
  REPORT_REASONS,
  REPORTS_PER_HOUR,
} from "@/lib/moderation";
import { ipHash, json, logAction, setModerationStatus } from "@/lib/moderation-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const fail = (error: string, status: number) => json({ error }, status);

const bodySchema = z.object({
  materialId: z.uuid(),
  reason: z.enum(REPORT_REASONS.map((r) => r.id)),
  details: z.string().trim().max(MAX_REPORT_DETAILS).default(""),
  rightsHolderName: z.string().trim().max(200).optional(),
  contactEmail: z.string().trim().max(254).optional(),
  originalWork: z.string().trim().max(1000).optional(),
  accurate: z.boolean().optional(),
  /** Honeypot: a hidden field people never fill in. */
  website: z.string().optional(),
});

const OPEN = ["open", "reviewing"] as const;

/**
 * Report a material. Written with the service role (the reports table has no
 * insert policy), after these checks: login (except for copyright reports),
 * the material is visible to the reporter, not their own, one open report per
 * person, and hourly limits per account and per IP. The uploader never learns
 * who reported. Reports from AUTO_HIDE_REPORTS different people, or a complete
 * copyright notice, hide the material until an admin reviews it.
 */
export async function POST(request: Request) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success) return fail("Please check the form and try again.", 400);
  const body = parsed.data;

  // A bot filled in the hidden field: pretend it worked.
  if (body.website) return json({ ok: true });

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user && !ANONYMOUS_REASONS.includes(body.reason)) return fail("Please log in to report for this reason.", 401);

  const copyright = body.reason === "copyright";
  if (copyright) {
    if (!body.rightsHolderName) return fail("Please give the rights holder's name.", 400);
    if (!body.contactEmail || !looksLikeEmail(body.contactEmail)) return fail("Please give a valid contact email.", 400);
    if (!body.originalWork) return fail("Please link to or describe the original work.", 400);
    if (body.accurate !== true) return fail("Please confirm that the information is accurate.", 400);
  }

  // The material must be one the reporter can see (read with their own session, or as a visitor).
  const material = await getMaterial(supabase, body.materialId).catch(() => null);
  if (!material) return fail("This material isn't available.", 404);
  if (user && material.uploaderId === user.id) return fail("You can't report your own material. You can delete or edit it instead.", 400);

  const admin = createAdminClient();
  if (!admin) {
    console.error("[reports] SUPABASE_SERVICE_ROLE_KEY is not set; reports can't be saved.");
    return fail("Reporting isn't available right now. Please try again later.", 503);
  }

  // Hourly limits, per account and per IP address.
  const hour = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const ip = ipHash(request);
  const [byUser, byIp] = await Promise.all([
    user
      ? admin.from("reports").select("id", { count: "exact", head: true }).eq("reporter_id", user.id).gte("created_at", hour)
      : Promise.resolve({ count: 0, error: null }),
    admin.from("reports").select("id", { count: "exact", head: true }).eq("reporter_ip_hash", ip).gte("created_at", hour),
  ]);
  if (byUser.error || byIp.error) {
    const missing = /reports|schema cache|does not exist/i.test(byUser.error?.message ?? byIp.error?.message ?? "");
    console.error("[reports] limit check failed", byUser.error ?? byIp.error);
    return fail(missing ? "Reporting needs a database update. Run supabase/migrations/add_moderation.sql." : "Couldn't send the report. Please try again.", 503);
  }
  if ((byUser.count ?? 0) >= REPORTS_PER_HOUR || (byIp.count ?? 0) >= REPORTS_PER_HOUR) {
    return fail("You've sent a lot of reports in a short time. Please try again in an hour.", 429);
  }

  const { data: report, error } = await admin
    .from("reports")
    .insert({
      material_id: material.id,
      reporter_id: user?.id ?? null,
      reporter_ip_hash: ip,
      reason: body.reason,
      details: body.details,
      rights_holder_name: copyright ? body.rightsHolderName : null,
      contact_email: copyright ? body.contactEmail : null,
      original_work: copyright ? body.originalWork : null,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return fail("You've already reported this material. A moderator will look at it.", 409);
    console.error("[reports] insert failed", error);
    return fail("Couldn't send the report. Please try again.", 500);
  }

  // Auto-hide, pending review.
  try {
    if (material.moderationStatus === "active") {
      if (copyright) {
        await setModerationStatus(admin, material.id, "hidden", MODERATION_REASONS.copyright);
        await logAction(admin, { action: "auto_hide", materialId: material.id, reportId: report.id, adminId: null, note: "Copyright notice received" });
      } else if (await countingReporters(admin, material.id) >= AUTO_HIDE_REPORTS) {
        await setModerationStatus(admin, material.id, "hidden", MODERATION_REASONS.autoHidden);
        await logAction(admin, {
          action: "auto_hide",
          materialId: material.id,
          reportId: report.id,
          adminId: null,
          note: `Reported by ${AUTO_HIDE_REPORTS} or more people`,
        });
      }
    }
  } catch (err) {
    // The report is saved either way; an admin will see it in the queue.
    console.error("[reports] auto-hide failed", err);
  }

  return json({ ok: true });
}

/** Different logged-in people with an open report on this material, not counting reporters marked as abusive. */
async function countingReporters(admin: NonNullable<ReturnType<typeof createAdminClient>>, materialId: string): Promise<number> {
  const { data: rows } = await admin.from("reports").select("reporter_id").eq("material_id", materialId).in("status", [...OPEN]).not("reporter_id", "is", null);
  const ids = [...new Set((rows ?? []).map((r) => r.reporter_id!))];
  if (!ids.length) return 0;
  const { data: ignored } = await admin.from("profiles").select("id").in("id", ids).eq("reports_ignored", true);
  const skip = new Set((ignored ?? []).map((p) => p.id));
  return ids.filter((id) => !skip.has(id)).length;
}
