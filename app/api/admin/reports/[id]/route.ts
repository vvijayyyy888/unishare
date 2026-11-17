import { getMaterial, getMaterialFiles } from "@/lib/materials";
import { json, notFound, requireAdmin } from "@/lib/moderation-server";

/**
 * One report with everything needed to decide: the full report (with the
 * reporter's details, for admins only), the material and its files (for the
 * preview), other reports on the same material, the moderation history, and
 * the uploader's strikes and other moderated materials.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/admin/reports/[id]">) {
  const access = await requireAdmin();
  if (!access) return notFound();
  const { admin, supabase } = access;
  const { id } = await ctx.params;

  const { data: report } = await admin.from("reports").select("*").eq("id", id).maybeSingle();
  if (!report) return json({ error: "That report doesn't exist." }, 404);

  // Read with the admin's own session: the policies let admins see hidden and removed materials.
  const material = await getMaterial(supabase, report.material_id).catch(() => null);
  const files = material ? await getMaterialFiles(supabase, material.id) : [];

  const [otherReports, actions, uploader, uploaderMaterials, reporter, reporterReports] = await Promise.all([
    admin
      .from("reports")
      .select("id, reason, status, created_at, reporter_id, details")
      .eq("material_id", report.material_id)
      .neq("id", report.id)
      .order("created_at", { ascending: false })
      .limit(50),
    admin
      .from("moderation_actions")
      .select("id, action, note, admin_id, created_at")
      .eq("material_id", report.material_id)
      .order("created_at", { ascending: false })
      .limit(50),
    material
      ? admin.from("profiles").select("id, full_name, upload_strikes, uploads_blocked, needs_review").eq("id", material.uploaderId).maybeSingle()
      : Promise.resolve({ data: null }),
    material
      ? admin
          .from("materials")
          .select("id, title, moderation_status, moderated_at")
          .eq("uploader_id", material.uploaderId)
          .neq("moderation_status", "active")
          .order("moderated_at", { ascending: false })
          .limit(20)
      : Promise.resolve({ data: [] }),
    report.reporter_id
      ? admin.from("profiles").select("id, full_name, reports_ignored").eq("id", report.reporter_id).maybeSingle()
      : Promise.resolve({ data: null }),
    report.reporter_id
      ? admin.from("reports").select("id", { count: "exact", head: true }).eq("reporter_id", report.reporter_id)
      : Promise.resolve({ count: 0 }),
  ]);

  // Emails come from Auth (admins only).
  const emailOf = async (userId: string | undefined | null) => {
    if (!userId) return null;
    const { data } = await admin.auth.admin.getUserById(userId);
    return data.user?.email ?? null;
  };
  const [uploaderEmail, reporterEmail] = await Promise.all([emailOf(material?.uploaderId), emailOf(report.reporter_id)]);

  return json({
    report,
    material,
    files,
    otherReports: otherReports.data ?? [],
    actions: actions.data ?? [],
    uploader: uploader.data ? { ...uploader.data, email: uploaderEmail } : null,
    uploaderMaterials: uploaderMaterials.data ?? [],
    reporter: reporter.data ? { ...reporter.data, email: reporterEmail, reportCount: reporterReports.count ?? 0 } : null,
  });
}
