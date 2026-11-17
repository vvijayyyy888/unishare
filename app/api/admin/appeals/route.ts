import { z } from "zod";
import { MAX_ADMIN_NOTE } from "@/lib/moderation";
import { json, logAction, notFound, notifyUploader, requireAdmin, setModerationStatus } from "@/lib/moderation-server";

/** Appeals (newest first). ?status=open (default) | approved | rejected | all. Admins only. */
export async function GET(request: Request) {
  const ctx = await requireAdmin();
  if (!ctx) return notFound();
  const { admin } = ctx;
  const status = new URL(request.url).searchParams.get("status") ?? "open";

  let query = admin
    .from("appeals")
    .select("id, material_id, uploader_id, message, status, created_at, resolution_note, material:materials(id, title, moderation_status, moderation_reason)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (status === "open" || status === "approved" || status === "rejected") query = query.eq("status", status);
  const { data, error } = await query;
  if (error) return json({ error: "Couldn't load appeals." }, 500);

  const ids = [...new Set((data ?? []).map((a) => a.uploader_id))];
  const { data: people } = ids.length ? await admin.from("profiles").select("id, full_name, upload_strikes").in("id", ids) : { data: [] };
  const byId = new Map((people ?? []).map((p) => [p.id, p]));
  return json({ appeals: (data ?? []).map((a) => ({ ...a, uploader: byId.get(a.uploader_id) ?? null })) });
}

const bodySchema = z.object({
  appealId: z.uuid(),
  decision: z.enum(["approve", "reject"]),
  note: z.string().trim().max(MAX_ADMIN_NOTE).default(""),
});

/** Approve (the material is restored) or reject an appeal. Admins only. */
export async function POST(request: Request) {
  const ctx = await requireAdmin();
  if (!ctx) return notFound();
  const { admin, adminId } = ctx;
  const parsed = bodySchema.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success) return json({ error: "That request wasn't valid." }, 400);
  const { appealId, decision, note } = parsed.data;

  const { data: appeal } = await admin.from("appeals").select("id, material_id, uploader_id, status").eq("id", appealId).maybeSingle();
  if (!appeal) return json({ error: "That appeal doesn't exist." }, 404);
  if (appeal.status !== "open") return json({ error: "This appeal was already decided." }, 409);

  try {
    const { error } = await admin
      .from("appeals")
      .update({ status: decision === "approve" ? "approved" : "rejected", resolved_at: new Date().toISOString(), resolved_by: adminId, resolution_note: note || null })
      .eq("id", appeal.id);
    if (error) throw error;
    if (decision === "approve") {
      await setModerationStatus(admin, appeal.material_id, "active", null);
    } else {
      const { data: material } = await admin.from("materials").select("title, moderation_status").eq("id", appeal.material_id).maybeSingle();
      if (material && material.moderation_status !== "active") {
        console.info(`[notify] to user ${appeal.uploader_id}: your appeal for "${material.title}" was not accepted.`);
        void notifyUploader; // TODO(email): send the decision too, see notifyUploader in lib/moderation-server.ts
      }
    }
  } catch (err) {
    console.error("[admin] appeal decision failed", err);
    return json({ error: "The decision couldn't be saved. Please try again." }, 500);
  }

  await logAction(admin, {
    action: decision === "approve" ? "approve_appeal" : "reject_appeal",
    materialId: appeal.material_id,
    targetUser: appeal.uploader_id,
    adminId,
    note,
  });
  return json({ ok: true });
}
