import { after } from "next/server";
import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { indexMaterial } from "@/lib/ai/material-index";
import { aiErrorResponse, aiJson } from "@/lib/ai/server";
import { createClient } from "@/lib/supabase/server";

// Embedding a long book takes a while; it carries on after the response.
export const maxDuration = 300;

/**
 * Prepare a material the signed-in user uploaded for the tutor's search (lib/ai/material-index.ts). Answers at
 * once and does the work afterwards. It costs no AI use (the site-wide embedding cap applies), and does nothing
 * for short materials or ones already prepared.
 */
export async function POST(_request: Request, ctx: RouteContext<"/api/materials/[id]/search-index">) {
  try {
    const { id } = await ctx.params;
    if (!z.string().uuid().safeParse(id).success) throw new AiError("invalid");
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) throw new AiError("unauthenticated");
    const { data, error } = await supabase.from("materials").select("uploader_id").eq("id", id).maybeSingle();
    if (error) {
      console.error("[retrieval] couldn't check the material", error);
      throw new AiError("failed");
    }
    // Someone else's material looks like a missing one, so the answer reveals nothing.
    if (data?.uploader_id !== auth.user.id) throw new AiError("not_found");
    after(() => indexMaterial(id));
    return aiJson({ queued: true }, 202);
  } catch (err) {
    return aiErrorResponse(err);
  }
}
