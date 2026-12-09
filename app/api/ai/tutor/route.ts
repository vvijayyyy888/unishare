import { aiErrorResponse, startAiRequest } from "@/lib/ai/server";
import { tutorBodySchema, tutorResponse } from "@/lib/ai/tutor-service";

export const maxDuration = 60;

/**
 * Ask the Tutor one question about a material: { materialId, message, regenerate? }. One AI use per
 * question, answered as a stream. The chat history is the server's (lib/ai/tutor-history.ts), not the browser's.
 */
export async function POST(request: Request) {
  try {
    const ctx = await startAiRequest(request, "tutor", tutorBodySchema);
    return await tutorResponse(request, ctx);
  } catch (err) {
    return aiErrorResponse(err);
  }
}
