import { aiJson, aiUsage } from "@/lib/ai/server";
import { createClient } from "@/lib/supabase/server";

/** AI uses left today for the signed-in user: { signedIn, limit, used, remaining, resetsAt }. No AI call. */
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return aiJson({ signedIn: false });
  const usage = await aiUsage(supabase, data.user.id);
  return aiJson({ signedIn: true, ...(usage ?? {}) });
}
