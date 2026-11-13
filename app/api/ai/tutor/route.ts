import { z } from "zod";
import { aiErrorResponse, claimAiCall, startAiRequest } from "@/lib/ai/server";
import { tutorStream } from "@/lib/ai/tutor";

export const maxDuration = 60;

const bodySchema = z.object({
  materialId: z.string(),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8_000) }))
    .min(1)
    .max(200)
    .refine((m) => m.at(-1)?.role === "user", "The last message must be the student's."),
});

/** Streams the reply as NDJSON. Tutor chats are never cached. */
export async function POST(request: Request) {
  try {
    const ctx = await startAiRequest(request, "tutor", bodySchema);
    await claimAiCall(ctx.supabase, "tutor");
    console.info("[ai] AI call: tutor");
    const stream = await tutorStream(ctx.tool, ctx.body.messages);
    return new Response(stream, {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (err) {
    return aiErrorResponse(err);
  }
}
