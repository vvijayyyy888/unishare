import "server-only";
import { ConversionError, convertOnServer, isServerConversionConfigured } from "./convert";
import { MAX_CONVERT_BYTES } from "./convert-formats";
import { hasPreview, PREVIEW_STALE_MS, previewPathFor, type PreviewState } from "./file-preview";
import { checkFile, FileProblem, formatBytes } from "./file-types";
import { BUCKET } from "./materials";
import { createAdminClient } from "./supabase/admin";

// Server side of Office → PDF previews. The conversion runs in the background
// (after the response), with the service role: it reads the original and
// writes "<original>.preview.pdf" into the uploader's own folder, then records
// the result on the material_files row. Users can't write those columns.

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

export interface PreviewFileRow {
  id: string;
  material_id: string;
  file_name: string;
  file_type: string;
  file_path: string;
  size_bytes: number;
}

let warnedSetup = false;
const NOT_SET_UP = "Slide and page previews aren't set up on this server yet, so the extracted text is shown instead.";

/** Why previews can't run on this server, or null when they can. Safe to show. */
export function previewSetupProblem(): string | null {
  const missing = !isServerConversionConfigured()
    ? "CLOUDCONVERT_API_KEY"
    : !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
      ? "SUPABASE_SERVICE_ROLE_KEY"
      : null;
  if (!missing) return null;
  if (!warnedSetup) console.warn(`[previews] ${missing} is not set, so PowerPoint and Word files are shown as text.`);
  warnedSetup = true;
  return NOT_SET_UP;
}

/** True when the preview columns are missing (add_file_previews.sql not run yet). */
export function isMissingPreviewColumns(error: { code?: string; message: string } | null): boolean {
  return !!error && (error.code === "42703" || error.code === "PGRST204" || /preview_/i.test(error.message));
}

export const MIGRATION_HINT = "Previews need a database update. Run supabase/migrations/add_file_previews.sql.";

/**
 * Mark a file "pending", unless it's already ready or being converted (and not
 * stuck). Returns false when another request got there first, so a file is
 * never converted twice at the same time.
 */
export async function claimPreview(admin: Admin, fileId: string): Promise<boolean> {
  const staleBefore = new Date(Date.now() - PREVIEW_STALE_MS).toISOString();
  const { data, error } = await admin
    .from("material_files")
    .update({ preview_status: "pending", preview_error: null, preview_updated_at: new Date().toISOString() })
    .eq("id", fileId)
    .or(`preview_status.is.null,preview_status.eq.failed,and(preview_status.eq.pending,preview_updated_at.lt.${staleBefore})`)
    .select("id");
  if (error) throw error;
  return !!data?.length;
}

export async function markPreviewFailed(admin: Admin, fileId: string, message: string) {
  await admin
    .from("material_files")
    .update({ preview_status: "failed", preview_error: message.slice(0, 500), preview_updated_at: new Date().toISOString() })
    .eq("id", fileId);
}

/**
 * Convert one file to PDF and store it. Never throws: the outcome is written
 * to the row (and returned). Takes up to ~2 minutes for a large deck.
 */
export async function buildPreview(admin: Admin, file: PreviewFileRow): Promise<PreviewState> {
  const started = Date.now();
  try {
    const type = file.file_type;
    if (!hasPreview(type)) throw new ConversionError("This type of file doesn't get a preview.", 400);
    if (file.size_bytes > MAX_CONVERT_BYTES) {
      throw new ConversionError(`Previews work on files up to ${formatBytes(MAX_CONVERT_BYTES)}; this one is ${formatBytes(file.size_bytes)}.`, 413);
    }

    const { data: blob, error } = await admin.storage.from(BUCKET).download(file.file_path);
    if (error || !blob) throw new ConversionError("The original file couldn't be found in storage.", 404);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (bytes.length > MAX_CONVERT_BYTES) {
      throw new ConversionError(`Previews work on files up to ${formatBytes(MAX_CONVERT_BYTES)}; this one is ${formatBytes(bytes.length)}.`, 413);
    }
    const name = file.file_name.split("/").pop() || `file.${type}`;
    try {
      checkFile(name, bytes.length, bytes.subarray(0, 8192));
    } catch (err) {
      throw new ConversionError(err instanceof FileProblem ? err.message : "The file couldn't be read.", 422);
    }

    const pdf = await convertOnServer({ bytes, fileName: name, from: type, to: "pdf" });
    const previewPath = previewPathFor(file.file_path);
    // The preview must live in the same (uploader's) folder as the original: the Storage
    // read policy only accepts previews inside the uploader's folder.
    if (previewPath.split("/")[0] !== file.file_path.split("/")[0]) throw new ConversionError("Unexpected storage path.", 500);

    const { error: uploadError } = await admin.storage
      .from(BUCKET)
      .upload(previewPath, new Blob([pdf.bytes], { type: "application/pdf" }), { contentType: "application/pdf", upsert: true });
    if (uploadError) {
      console.error("[previews] couldn't store the preview", file.id, uploadError.message);
      throw new ConversionError(
        /maximum allowed size|too large|exceeded/i.test(uploadError.message)
          ? "The preview PDF is larger than storage allows. Download the original to view it."
          : "The preview couldn't be saved. Please retry.",
      );
    }

    const { error: rowError } = await admin
      .from("material_files")
      .update({ preview_status: "ready", preview_pdf_path: previewPath, preview_error: null, preview_updated_at: new Date().toISOString() })
      .eq("id", file.id);
    if (rowError) {
      // The material (and its row) was deleted while converting: don't leave the PDF behind.
      await admin.storage.from(BUCKET).remove([previewPath]);
      throw new ConversionError("The preview couldn't be saved. Please retry.");
    }
    console.info(`[previews] ${file.id} ready in ${Math.round((Date.now() - started) / 1000)}s`);
    return { status: "ready" };
  } catch (err) {
    const message =
      err instanceof ConversionError
        ? err.message
        : "Something went wrong while preparing the preview. Please retry.";
    if (!(err instanceof ConversionError)) console.error("[previews] unexpected", file.id, err);
    await markPreviewFailed(admin, file.id, message).catch(() => {});
    return { status: "failed", error: message };
  }
}

/** Give a quota reservation back (the conversion failed, or never started). */
export async function refundPreviewClaim(admin: Admin, claimId: string | null) {
  if (claimId) await admin.from("conversions").delete().eq("id", claimId);
}
