import "server-only";
import { cleanExtractedText } from "../clean-text";
import { PROVIDER_SETTINGS } from "./config";
import { sampleAcross, trimHistory } from "./context";
import { AiError } from "./errors";
import { parseJsonLoosely } from "./json";
import { generate, type AiMessage } from "./provider";
import { PROMPTS, TUTOR_SUGGESTIONS_MARKER } from "./prompts";
import { tutorSuggestionsSchema } from "./schemas";
import type { ToolContext } from "./tools";

/** One line of the tutor's NDJSON response stream. */
export type TutorStreamEvent =
  | { type: "token"; text: string }
  | { type: "done"; suggestions: string[] }
  | { type: "error"; message: string; code: AiError["code"] };

const TUTOR_MAX_OUTPUT_TOKENS = 1_024;

/**
 * Start the tutor's reply. Resolves once the provider has accepted the request
 * (so rate limits and missing keys still become a normal JSON error), then
 * streams NDJSON events: text as it is written, then the follow-up suggestions.
 */
export async function tutorStream(ctx: ToolContext, history: AiMessage[]): Promise<ReadableStream<Uint8Array>> {
  const { maxInputChars } = PROVIDER_SETTINGS[ctx.provider];
  // Split the budget: most for the document, the rest for the conversation.
  const document = sampleAcross(cleanExtractedText(ctx.materialText), Math.floor(maxInputChars * 0.65));
  const messages = trimHistory(history, Math.floor(maxInputChars * 0.35));
  if (!messages.length) throw new AiError("invalid");

  const tokens = await generate({
    provider: ctx.provider,
    stream: true,
    signal: ctx.signal,
    maxOutputTokens: TUTOR_MAX_OUTPUT_TOKENS,
    system: `${PROMPTS.tutor(ctx.materialTitle)}\n\n<document>\n${document}\n</document>`,
    messages,
  });

  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      const send = (event: TutorStreamEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      const splitter = new SuggestionSplitter();
      try {
        for await (const piece of tokens) {
          const text = splitter.push(piece);
          if (text) send({ type: "token", text });
        }
        const { text, suggestions } = splitter.end();
        if (text) send({ type: "token", text });
        send({ type: "done", suggestions });
      } catch (err) {
        const e = err instanceof AiError ? err : new AiError("failed");
        send({ type: "error", message: e.message, code: e.code });
      } finally {
        controller.close();
      }
    },
  });
}

/**
 * Passes the reply through as it streams, but holds back anything from the
 * "SUGGESTIONS:" line on, which is parsed into the clickable follow-ups.
 */
class SuggestionSplitter {
  private buffer = "";
  private tail: string | null = null;

  push(piece: string): string {
    if (this.tail !== null) {
      this.tail += piece;
      return "";
    }
    this.buffer += piece;
    const at = this.buffer.indexOf(TUTOR_SUGGESTIONS_MARKER);
    if (at >= 0) {
      const text = this.buffer.slice(0, at);
      this.tail = this.buffer.slice(at + TUTOR_SUGGESTIONS_MARKER.length);
      this.buffer = "";
      return text;
    }
    // Keep back just enough to catch a marker split across pieces.
    const safe = Math.max(0, this.buffer.length - TUTOR_SUGGESTIONS_MARKER.length);
    const text = this.buffer.slice(0, safe);
    this.buffer = this.buffer.slice(safe);
    return text;
  }

  end(): { text: string; suggestions: string[] } {
    const text = this.buffer;
    this.buffer = "";
    if (this.tail === null) return { text, suggestions: [] };
    const parsed = tutorSuggestionsSchema.safeParse(parseJsonLoosely(this.tail));
    return { text, suggestions: parsed.success ? parsed.data.slice(0, 3) : [] };
  }
}
