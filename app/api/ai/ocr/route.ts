import { z } from "zod";
import { PROVIDER_SETTINGS, visionProviderFor } from "@/lib/ai/config";
import { AiError } from "@/lib/ai/errors";
import { recogniseText } from "@/lib/ai/ocr";
import { aiErrorResponse, aiJson, claimAiCall } from "@/lib/ai/server";
import { checkFile, FILE_TYPE_INFO, FileProblem, fileTypeOf, formatBytes } from "@/lib/file-types";
import { BUCKET } from "@/lib/materials";
import { createClient } from "@/lib/supabase/server";

// Scanned documents with many pages take a while to read.
export const maxDuration = 300;

const bodySchema = z.object({ path: z.string().min(3).max(512) });

const OCR_TYPES = new Set(["pdf", "png", "jpg"]);

/**
 * Read the text in an image or scanned PDF that the signed-in user has just
 * uploaded to their own Storage folder. Counts as one AI call.
 */
export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) throw new AiError("unauthenticated");

    const parsed = bodySchema.safeParse(await request.json().catch(() => undefined));
    if (!parsed.success) throw new AiError("invalid");
    const { path } = parsed.data;
    const type = fileTypeOf(path);
    if (!path.startsWith(`${auth.user.id}/`) || path.split("/").includes("..") || !type || !OCR_TYPES.has(type)) {
      throw new AiError("invalid", "Text recognition only works on your own uploaded images and PDFs.");
    }

    const provider = visionProviderFor();
    const limit = PROVIDER_SETTINGS[provider].maxFileBytes;
    const { data: blob, error } = await supabase.storage.from(BUCKET).download(path);
    if (error || !blob) throw new AiError("not_found", "The uploaded file couldn't be found. Please upload it again.");
    if (blob.size > limit) {
      throw new AiError("invalid", `This file is ${formatBytes(blob.size)}; text recognition works on files up to ${formatBytes(limit)}.`);
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const name = path.split("/").pop() ?? path;
    try {
      checkFile(name, bytes.length, bytes.subarray(0, 8192));
    } catch (err) {
      throw new AiError("invalid", err instanceof FileProblem ? err.message : "That file couldn't be read.");
    }

    await claimAiCall(supabase, "ocr");
    const mimeType = FILE_TYPE_INFO[type].mime as "application/pdf" | "image/png" | "image/jpeg";
    const text = await recogniseText(provider, { mimeType, data: Buffer.from(bytes).toString("base64") }, name, request.signal);
    return aiJson({ text });
  } catch (err) {
    return aiErrorResponse(err);
  }
}
