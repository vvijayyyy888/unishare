import { after } from "next/server";
import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { embedMaterial } from "@/lib/ai/search-embedding";
import { aiErrorResponse, aiJson } from "@/lib/ai/server";
import { createClient } from "@/lib/supabase/server";

// Room for the two retries after the response.
export const maxDuration = 60;

/**
 * Bring a material the signed-in user uploaded up to date for Browse's meaning search (lib/ai/search-embedding.ts),
 * after an upload or an edit. Answers at once and does the work afterwards. It costs no AI use (the site-wide
 * embedding cap applies), embeds only public materials, and does nothing when what it would embed hasn't changed.
 */
export async function POST(_request: Request, ctx: RouteContext<"/api/materials/[id]/search-embedding">) {
  try {
    const { id } = await ctx.params;
    if (!z.string().uuid().safeParse(id).success) throw new AiError("invalid");
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) throw new AiError("unauthenticated");
    const { data, error } = await supabase.from("materials").select("uploader_id").eq("id", id).maybeSingle();
    if (error) {
      console.error("[search] couldn't check the material", error);
      throw new AiError("failed");
    }
    // Someone else's material looks like a missing one, so the answer reveals nothing.
    if (data?.uploader_id !== auth.user.id) throw new AiError("not_found");
    after(() => embedMaterial(id));
    return aiJson({ queued: true }, 202);
  } catch (err) {
    return aiErrorResponse(err);
  }
}
