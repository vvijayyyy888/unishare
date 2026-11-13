import { timingSafeEqual } from "node:crypto";
import { PREVIEW_STALE_MS, PREVIEW_TYPES } from "@/lib/file-preview";
import { fileTypeOf } from "@/lib/file-types";
import { MAX_TEXT_CHARS } from "@/lib/materials";
import { buildPreview, claimPreview, isMissingPreviewColumns, MIGRATION_HINT, previewSetupProblem } from "@/lib/previews";
import { createAdminClient } from "@/lib/supabase/admin";

// Converting a few large decks one after another takes a while.
export const maxDuration = 300;

/** Stop starting new conversions after this long, so the last one can finish within maxDuration. */
const START_BUDGET_MS = 150_000;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * One-time job: make previews for PowerPoint and Word files uploaded before
 * previews existed. Not for users: it needs PREVIEW_BACKFILL_SECRET, runs with
 * the service role and doesn't count against anyone's daily limit (it does
 * use CloudConvert credits). Each call converts a few files; call it again
 * until "remaining" is 0:
 *
 *   curl -X POST -H "Authorization: Bearer $PREVIEW_BACKFILL_SECRET" \
 *     "http://localhost:3000/api/previews/backfill?limit=3"
 *
 * Add &retryFailed=1 to also retry files whose preview failed before.
 */
export async function POST(request: Request) {
  const secret = process.env.PREVIEW_BACKFILL_SECRET?.trim();
  if (!secret) return json({ error: "Set PREVIEW_BACKFILL_SECRET on the server to use this route." }, 404);
  const given = Buffer.from(request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "");
  const expected = Buffer.from(secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return json({ error: "Not allowed." }, 401);

  const setup = previewSetupProblem();
  const admin = createAdminClient();
  if (setup || !admin) return json({ error: "Set CLOUDCONVERT_API_KEY and SUPABASE_SERVICE_ROLE_KEY first." }, 503);

  const params = new URL(request.url).searchParams;
  const limit = Math.min(Math.max(Number(params.get("limit")) || 3, 1), 10);
  const retryFailed = params.get("retryFailed") === "1";

  // 1. Single-file materials from before multi-file uploads have no file row to hold
  //    a preview: give them one (same path and text as the material).
  const created = await addMissingFileRows(admin);

  // 2. Files still without a preview.
  const staleBefore = new Date(Date.now() - PREVIEW_STALE_MS).toISOString();
  const statusFilter = [
    "preview_status.is.null",
    `and(preview_status.eq.pending,preview_updated_at.lt.${staleBefore})`,
    ...(retryFailed ? ["preview_status.eq.failed"] : []),
  ].join(",");
  const todo = () =>
    admin
      .from("material_files")
      .select("id, material_id, file_name, file_type, file_path, size_bytes", { count: "exact" })
      .in("file_type", [...PREVIEW_TYPES])
      .or(statusFilter)
      .order("created_at");

  const { data: rows, error } = await todo().limit(limit);
  if (error) return json({ error: isMissingPreviewColumns(error) ? MIGRATION_HINT : error.message }, 500);

  const started = Date.now();
  const results: { fileId: string; name: string; status: string; error?: string }[] = [];
  for (const row of rows) {
    if (Date.now() - started > START_BUDGET_MS) break;
    if (!(await claimPreview(admin, row.id))) continue; // someone else is converting it
    const result = await buildPreview(admin, row);
    results.push({ fileId: row.id, name: row.file_name, ...result });
  }

  const { count } = await todo().limit(1);
  return json({ createdFileRows: created, processed: results, remaining: count ?? null });
}

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

async function addMissingFileRows(admin: Admin): Promise<number> {
  const { data: materials } = await admin
    .from("materials")
    .select("id, file_name, file_path, file_size, extracted_text")
    .or("file_name.ilike.%.pptx,file_name.ilike.%.docx")
    .limit(500);
  if (!materials?.length) return 0;
  const { data: existing } = await admin
    .from("material_files")
    .select("material_id")
    .in("material_id", materials.map((m) => m.id));
  const withRows = new Set((existing ?? []).map((r) => r.material_id));
  const missing = materials.filter((m) => !withRows.has(m.id));
  if (!missing.length) return 0;
  const { error } = await admin.from("material_files").insert(
    missing.map((m) => ({
      material_id: m.id,
      file_name: m.file_name.slice(-255),
      file_type: fileTypeOf(m.file_name) ?? "pptx",
      file_path: m.file_path,
      size_bytes: m.file_size,
      extracted_text: m.extracted_text.slice(0, MAX_TEXT_CHARS),
      sort_order: 0,
    })),
  );
  if (error) {
    console.error("[previews] couldn't add file rows", error);
    return 0;
  }
  return missing.length;
}
