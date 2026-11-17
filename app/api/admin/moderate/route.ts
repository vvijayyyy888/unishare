import { z } from "zod";
import { ADMIN_ACTIONS, MAX_ADMIN_NOTE, reasonLabel } from "@/lib/moderation";
import { addStrike, json, logAction, notFound, requireAdmin, setModerationStatus } from "@/lib/moderation-server";

const bodySchema = z.object({
  action: z.enum(ADMIN_ACTIONS),
  reportId: z.uuid().optional(),
  materialId: z.uuid().optional(),
  /** The uploader (strike, block) or reporter (mark abusive) an account action is about. */
  userId: z.uuid().optional(),
  note: z.string().trim().max(MAX_ADMIN_NOTE).default(""),
});

const OPEN = ["open", "reviewing"] as const;

/**
 * One admin action, written to the audit log:
 *   dismiss            close the report, nothing else changes
 *   hide | remove      hide (pending) or remove the material; its open reports are closed as actioned
 *   restore            make it visible again; its open reports are closed as dismissed
 *   strike             add a strike to the uploader (3 flags the account for review)
 *   block_uploads | unblock_uploads
 *   mark_abusive | unmark_abusive   the reporter's reports stop / start counting towards auto-hiding
 * Admins only (checked here, on the server); everyone else gets 404.
 */
export async function POST(request: Request) {
  const ctx = await requireAdmin();
  if (!ctx) return notFound();
  const { admin, adminId } = ctx;

  const parsed = bodySchema.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success) return json({ error: "That request wasn't valid." }, 400);
  const { action, reportId, note } = parsed.data;
  let { materialId, userId } = parsed.data;

  const report = reportId ? (await admin.from("reports").select("id, material_id, reason, reporter_id").eq("id", reportId).maybeSingle()).data : null;
  if (reportId && !report) return json({ error: "That report doesn't exist." }, 404);
  materialId ??= report?.material_id;
  const now = new Date().toISOString();
  const resolve = (status: "actioned" | "dismissed") => ({ status, resolved_at: now, resolved_by: adminId, resolution_note: note || null });

  try {
    switch (action) {
      case "dismiss": {
        if (!report) return json({ error: "Choose a report to dismiss." }, 400);
        await admin.from("reports").update(resolve("dismissed")).eq("id", report.id);
        break;
      }
      case "hide":
      case "remove":
      case "restore": {
        if (!materialId) return json({ error: "Choose a material." }, 400);
        const status = action === "restore" ? "active" : action === "hide" ? "hidden" : "removed";
        // What the uploader sees: generic, never who reported or the admin's note.
        const reason =
          action === "hide"
            ? "A moderator is reviewing this material."
            : action === "remove"
              ? `Removed after review${report ? ` (${reasonLabel(report.reason).toLowerCase()})` : ""}.`
              : null;
        const material = await setModerationStatus(admin, materialId, status, reason);
        if (!material) return json({ error: "That material doesn't exist." }, 404);
        await admin
          .from("reports")
          .update(resolve(action === "restore" ? "dismissed" : "actioned"))
          .eq("material_id", materialId)
          .in("status", [...OPEN]);
        break;
      }
      case "strike":
      case "block_uploads":
      case "unblock_uploads": {
        if (!userId && materialId) userId = (await admin.from("materials").select("uploader_id").eq("id", materialId).maybeSingle()).data?.uploader_id;
        if (!userId) return json({ error: "Choose an uploader." }, 400);
        if (action === "strike") {
          const strikes = await addStrike(admin, userId);
          await logAction(admin, { action, materialId, reportId, targetUser: userId, adminId, note: note || `Strike ${strikes}` });
          return json({ ok: true, strikes });
        }
        const { error } = await admin
          .from("profiles")
          .update({ uploads_blocked: action === "block_uploads", needs_review: false })
          .eq("id", userId);
        if (error) throw error;
        break;
      }
      case "mark_abusive":
      case "unmark_abusive": {
        userId ??= report?.reporter_id ?? undefined;
        if (!userId) return json({ error: "This report has no logged-in reporter." }, 400);
        const { error } = await admin.from("profiles").update({ reports_ignored: action === "mark_abusive" }).eq("id", userId);
        if (error) throw error;
        break;
      }
    }
  } catch (err) {
    console.error("[admin] action failed", action, err);
    return json({ error: "The action couldn't be saved. Please try again." }, 500);
  }

  await logAction(admin, { action, materialId, reportId, targetUser: userId, adminId, note });
  return json({ ok: true });
}
