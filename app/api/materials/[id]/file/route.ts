import { BUCKET, getMaterial, getMaterialFiles } from "@/lib/materials";
import { createClient } from "@/lib/supabase/server";

/** Long enough for the browser to start loading the file, short enough not to be worth sharing. */
const SIGNED_URL_SECONDS = 300;

const noStore = { "Cache-Control": "private, no-store" };

/**
 * Open (or download) one of a material's files, or (preview=1) the PDF preview
 * of a PowerPoint or Word file. The bucket is private, so files are never
 * reachable by a public URL: this checks, with the visitor's own session, that
 * they may read the material (public, or their own), then redirects to a
 * short-lived signed URL. Storage policies check again when the URL is signed.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/materials/[id]/file">) {
  const { id } = await ctx.params;
  const params = new URL(request.url).searchParams;
  const index = Number(params.get("i") ?? 0);
  const download = params.get("download") === "1";
  const preview = params.get("preview") === "1";

  const supabase = await createClient();
  const material = await getMaterial(supabase, id).catch(() => null);
  // Missing and private-to-someone-else look the same, so the response doesn't reveal which.
  if (!material) return new Response("This material doesn't exist or is private.", { status: 404, headers: noStore });

  const files = await getMaterialFiles(supabase, material.id);
  const file = files.length ? files[Number.isInteger(index) && index >= 0 ? index : -1] : { path: material.filePath, name: material.fileName };
  if (!file) return new Response("That file isn't part of this material.", { status: 404, headers: noStore });

  let path = file.path;
  let name = file.name.split("/").pop() ?? "file";
  if (preview) {
    // Read the preview's path with the visitor's session too (Row Level Security applies).
    const fileId = "id" in file ? file.id : null;
    const { data: row } = fileId
      ? await supabase.from("material_files").select("preview_pdf_path, preview_status").eq("id", fileId).maybeSingle()
      : { data: null };
    if (!row?.preview_pdf_path || row.preview_status !== "ready") {
      return new Response("This file has no preview yet.", { status: 404, headers: noStore });
    }
    path = row.preview_pdf_path;
    name = `${name.replace(/\.[^.]+$/, "")}.pdf`;
  }

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, SIGNED_URL_SECONDS, download ? { download: name } : undefined);
  if (error || !data) {
    console.error("[files] couldn't sign a URL", error);
    return new Response("The file couldn't be opened. Please try again.", { status: 404, headers: noStore });
  }
  return new Response(null, { status: 302, headers: { Location: data.signedUrl, ...noStore } });
}
