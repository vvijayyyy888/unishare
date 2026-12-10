import "server-only";
import { cleanExtractedText } from "../clean-text";
import { MAX_TUTOR_MESSAGE_CHARS, TUTOR_CONTEXT_MESSAGES } from "../tutor-limits";
import type { Citation } from "../types";
import { PROVIDER_SETTINGS } from "./config";
import { sampleAcross, trimHistory } from "./context";
import { AiError } from "./errors";
import { citationsFor, excerptBlock, fitExcerpts, type Excerpt } from "./excerpts";
import { parseJsonLoosely } from "./json";
import { generate, type AiMessage } from "./provider";
import { PROMPTS, TUTOR_SUGGESTIONS_MARKER } from "./prompts";
import { tutorSuggestionsSchema } from "./schemas";
import type { ToolContext } from "./tools";

const TUTOR_MAX_OUTPUT_TOKENS = 1_024;

export { MAX_TUTOR_MESSAGE_CHARS, TUTOR_CONTEXT_MESSAGES };

/** The material's pages are marked ("## Page 3", as the scanned-PDF reader writes them), so page numbers can be cited. */
export const hasPageMarkers = (text: string) => /^#{1,3}\s*Page\s+\d+\s*$/im.test(text);

/** The material goes between <document> or <excerpts> tags: a closing tag inside it must not end them early. */
const fenced = (text: string) => text.replace(/<\s*\/\s*(document|excerpts)\s*>/gi, "< /$1 >");

/** The title goes into the instructions: one short line, no quotes to break out of. */
const titleLine = (title: string) => title.replace(/\s+/g, " ").replace(/["“”]/g, "'").trim().slice(0, 120);

/**
 * Two messages in a row from the same side (possible only if the saved chat was written by hand)
 * become one, so the conversation always alternates, as every provider requires.
 */
export function alternating(messages: AiMessage[]): AiMessage[] {
  const out: AiMessage[] = [];
  for (const m of messages) {
    const last = out.at(-1);
    if (last && last.role === m.role) last.content = `${last.content}\n\n${m.content}`;
    else out.push({ role: m.role, content: m.content });
  }
  return out;
}

export interface TutorAnswer {
  /** The whole answer, without the follow-up suggestions line. */
  text: string;
  suggestions: string[];
  /** The pages it cites from the excerpts it was given (none when it was given the whole material). */
  citations: Citation[];
}

/**
 * The tutor's answer to the last message of `conversation` (oldest first, ending with the student's
 * question): the system prompt, the material and the conversation go to the provider, and `onText` gets
 * the answer as it is written. The material is the `retrieved` excerpts (best first) when there are any,
 * otherwise its whole text, sampled to fit. Resolves with the whole answer and the follow-up
 * suggestions. Throws AiError ("busy", "too_large", ...); an aborted `ctx.signal` stops it.
 */
export async function tutorAnswer(
  ctx: ToolContext,
  conversation: AiMessage[],
  onText: (text: string) => void,
  retrieved: Excerpt[] = [],
): Promise<TutorAnswer> {
  const { maxInputChars } = PROVIDER_SETTINGS[ctx.provider];
  // Split the budget: most for the material, the rest for the conversation.
  const budget = Math.floor(maxInputChars * 0.65);
  const excerpts = fitExcerpts(retrieved, budget);
  const title = titleLine(ctx.materialTitle);
  const material = () => {
    if (excerpts.length) {
      const block = fenced(excerptBlock(excerpts));
      return `${PROMPTS.tutorExcerpts(title, excerpts.some((e) => e.page !== null))}\n\n<excerpts>\n${block}\n</excerpts>`;
    }
    const document = sampleAcross(cleanExtractedText(ctx.materialText), budget);
    return `${PROMPTS.tutor(title, hasPageMarkers(document))}\n\n<document>\n${fenced(document)}\n</document>`;
  };
  const messages = trimHistory(alternating(conversation), Math.floor(maxInputChars * 0.35), MAX_TUTOR_MESSAGE_CHARS);
  if (!messages.length || messages.at(-1)?.role !== "user") throw new AiError("invalid");

  const tokens = await generate({
    provider: ctx.provider,
    stream: true,
    signal: ctx.signal,
    maxOutputTokens: TUTOR_MAX_OUTPUT_TOKENS,
    system: material(),
    messages,
  });

  const splitter = new SuggestionSplitter();
  let text = "";
  for await (const piece of tokens) {
    const shown = splitter.push(piece);
    if (shown) {
      text += shown;
      onText(shown);
    }
  }
  const end = splitter.end();
  if (end.text) {
    text += end.text;
    onText(end.text);
  }
  // Nothing readable came back (an empty answer): not something to save or show as an answer.
  if (!text.trim()) throw new AiError("bad_output");
  return { text: text.trimEnd(), suggestions: end.suggestions, citations: citationsFor(text, excerpts) };
}

/**
 * Passes the reply through as it streams, but holds back anything from the
 * "SUGGESTIONS:" line on, which is parsed into the clickable follow-ups.
 */
export class SuggestionSplitter {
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
