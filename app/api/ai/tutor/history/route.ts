import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { aiErrorResponse, aiJson } from "@/lib/ai/server";
import { clearTutorMessages, loadTutorMessages, TUTOR_HISTORY_SHOWN } from "@/lib/ai/tutor-history";
import { createClient } from "@/lib/supabase/server";

const materialSchema = z.string().uuid();

/** The signed-in user and the material id from the query (?materialId=…). Throws AiError. */
async function startHistoryRequest(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new AiError("unauthenticated", "Log in to use the tutor.");
  const materialId = materialSchema.safeParse(new URL(request.url).searchParams.get("materialId"));
  if (!materialId.success) throw new AiError("invalid");
  return { supabase, userId: auth.user.id, materialId: materialId.data };
}

/**
 * The student's saved chat with the Tutor for a material: { messages: [{ role, content, citations? }] }, oldest
 * first, the last TUTOR_HISTORY_SHOWN. Only their own messages (the database's row level security
 * says the same). No AI call, nothing counted.
 */
export async function GET(request: Request) {
  try {
    const { supabase, userId, materialId } = await startHistoryRequest(request);
    const saved = await loadTutorMessages(supabase, userId, materialId, TUTOR_HISTORY_SHOWN);
    return aiJson({ messages: saved.map(({ role, content, citations }) => ({ role, content, ...(citations ? { citations } : {}) })) });
  } catch (err) {
    return aiErrorResponse(err);
  }
}

/** New chat: delete the student's saved messages for this material. */
export async function DELETE(request: Request) {
  try {
    const { supabase, userId, materialId } = await startHistoryRequest(request);
    await clearTutorMessages(supabase, userId, materialId);
    return aiJson({ cleared: true });
  } catch (err) {
    return aiErrorResponse(err);
  }
}
