import { after } from "next/server";
import { z } from "zod";
import { MAX_CONVERT_BYTES } from "@/lib/convert-formats";
import { hasPreview, previewStateOf, type PreviewState, type PreviewStatusResponse } from "@/lib/file-preview";
import { formatBytes } from "@/lib/file-types";
import { getMaterial } from "@/lib/materials";
import {
  buildPreview,
  claimPreview,
  isMissingPreviewColumns,
  markPreviewFailed,
  MIGRATION_HINT,
  previewSetupProblem,
  refundPreviewClaim,
} from "@/lib/previews";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// The conversion runs after the response (see `after` below) and can take ~2 minutes.
export const maxDuration = 300;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const fail = (error: string, status: number) => json({ status: "failed", error }, status);

const PREVIEW_COLUMNS = "id, material_id, file_name, file_type, file_path, size_bytes, preview_status, preview_error, preview_updated_at";

/**
 * Preview states of a material's PowerPoint and Word files. Read with the
 * visitor's own session, so a private material answers 404 to anyone else.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/materials/[id]/preview">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const material = await getMaterial(supabase, id).catch(() => null);
  if (!material) return json({ error: "This material doesn't exist or is private." }, 404);

  const { data, error } = await supabase.from("material_files").select(PREVIEW_COLUMNS).eq("material_id", material.id);
  if (error) {
    if (isMissingPreviewColumns(error)) return json({ configured: false, files: {} } satisfies PreviewStatusResponse);
    console.error("[previews] couldn't read states", error);
    return json({ error: "Couldn't check the preview." }, 500);
  }
  const files: Record<string, PreviewState> = {};
  for (const row of data) if (hasPreview(row.file_type)) files[row.id] = previewStateOf(row);
  return json({ configured: previewSetupProblem() === null, files } satisfies PreviewStatusResponse);
}

const bodySchema = z.object({ fileId: z.uuid() });

/**
 * Start (or retry) the PDF preview of one file. Only the material's uploader
 * can, and each preview counts against their daily preview limit. Answers at
 * once; the conversion continues in the background.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/materials/[id]/preview">) {
  const setup = previewSetupProblem();
  if (setup) return fail(setup, 503);
  const admin = createAdminClient();
  if (!admin) return fail("Previews aren't set up on this server yet.", 503);

  // 1. Signed in (checked with the Auth server), and the material's owner.
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return fail("Please log in to generate a preview.", 401);

  const { id } = await ctx.params;
  const material = await getMaterial(supabase, id).catch(() => null);
  if (!material) return fail("This material doesn't exist or is private.", 404);
  if (material.uploaderId !== auth.user.id) return fail("Only the person who uploaded this material can generate its preview.", 403);

  const parsed = bodySchema.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success) return fail("Which file? The request was incomplete.", 400);

  // 2. The file: part of this material, a PowerPoint or Word file, not too large.
  const { data: file, error } = await supabase
    .from("material_files")
    .select(PREVIEW_COLUMNS)
    .eq("id", parsed.data.fileId)
    .eq("material_id", material.id)
    .maybeSingle();
  if (error) return fail(isMissingPreviewColumns(error) ? MIGRATION_HINT : "Couldn't find that file. Please retry.", isMissingPreviewColumns(error) ? 503 : 500);
  if (!file) return fail("That file isn't part of this material.", 404);
  if (!hasPreview(file.file_type)) return fail("Only PowerPoint and Word files get a preview.", 400);

  const current = previewStateOf(file);
  if (current.status === "ready" || current.status === "pending") return json(current);

  if (file.size_bytes > MAX_CONVERT_BYTES) {
    const message = `Previews work on files up to ${formatBytes(MAX_CONVERT_BYTES)}; this one is ${formatBytes(file.size_bytes)}.`;
    await markPreviewFailed(admin, file.id, message);
    return fail(message, 413);
  }

  // 3. Mark it pending, unless another request just did.
  try {
    if (!(await claimPreview(admin, file.id))) return json({ status: "pending" } satisfies PreviewState);
  } catch (err) {
    console.error("[previews] couldn't mark pending", err);
    return fail("The preview couldn't be started. Please retry.", 500);
  }

  // 4. Daily limit, claimed atomically in the database as this user.
  const { data: claimId, error: claimError } = await supabase.rpc("claim_preview_conversion");
  if (claimError || !claimId) {
    const message = claimError
      ? /claim_preview_conversion|function|schema cache/i.test(claimError.message)
        ? MIGRATION_HINT
        : "Couldn't check your daily preview limit. Please retry."
      : "You've reached today's limit for previews. Retry tomorrow (UTC); the text view works meanwhile.";
    if (claimError) console.error("[previews] quota check failed", claimError);
    await markPreviewFailed(admin, file.id, message);
    return fail(message, claimError ? 503 : 429);
  }

  // 5. Convert after the response, so the student isn't kept waiting.
  after(async () => {
    const result = await buildPreview(admin, file);
    // Failed conversions shouldn't use up the limit.
    if (result.status !== "ready") await refundPreviewClaim(admin, claimId).catch(() => {});
  });
  return json({ status: "pending" } satisfies PreviewState, 202);
}
