import { z } from "zod";
import { defaultSemanticDeps, SEMANTIC, semanticSearch } from "@/lib/ai/semantic-search";
import { aiJson } from "@/lib/ai/server";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 15;

const uuid = z.string().uuid().nullable();
const short = z.string().max(80).nullable();

const bodySchema = z.object({
  q: z.string().max(SEMANTIC.maxQueryChars),
  filters: z.object({
    universityId: uuid,
    courseId: uuid,
    professor: short,
    year: z.number().int().min(1980).max(2100).nullable(),
    term: short,
    materialType: short,
    language: short,
    sector: short,
    role: z.enum(["student", "professor"]).nullable(),
    date: z.enum(["24h", "7d", "30d"]).nullable(),
    exceptMine: z.boolean(),
  }),
});

/**
 * The materials closest in meaning to a submitted Browse search (lib/ai/semantic-search.ts), for a signed-in
 * user. It never reports a problem: without matches Browse shows its keyword results.
 */
export async function POST(request: Request) {
  const none = (status = 200) => aiJson({ matches: [] }, status);
  try {
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return none(400);
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    // Signed-out visitors get keyword results: there is no one to hold to a limit.
    if (!auth.user) return none();
    const deps = defaultSemanticDeps(supabase);
    if (!deps) return none();
    return aiJson({ matches: await semanticSearch(auth.user.id, body.data.q, body.data.filters, deps) });
  } catch (err) {
    console.warn("[search] meaning search unavailable:", (err as Error).name);
    return none();
  }
}
