import type { AiMessage } from "./provider";

/**
 * Text for one request: whole if it fits in `maxChars`, otherwise evenly spaced
 * excerpts from start to end so the model still sees all parts of the document.
 */
export function sampleAcross(text: string, maxChars: number, pieces = 8): string {
  if (text.length <= maxChars) return text;
  const separator = "\n\n…\n\n";
  const size = Math.floor((maxChars - pieces * 40) / pieces);
  const step = (text.length - size) / (pieces - 1);
  return Array.from({ length: pieces }, (_, i) => {
    const start = Math.round(i * step);
    return `[Excerpt ${i + 1} of ${pieces}]\n${text.slice(start, start + size)}`;
  }).join(separator);
}

/**
 * Split a document into sections: by its headings when it has them, otherwise
 * into chunks of about `maxChars` at paragraph breaks (or hard cuts for walls of text).
 */
export function splitIntoSections(text: string, maxChars = 6_000): string[] {
  const byHeading = text.split(/\n(?=##\s)/).map((s) => s.trim()).filter(Boolean);
  const sections = byHeading.length > 1 ? byHeading : [text];
  return sections.flatMap((section) => {
    if (section.length <= maxChars) return [section];
    const chunks: string[] = [];
    let current = "";
    for (const para of section.split(/\n\s*\n/)) {
      if (current && current.length + para.length > maxChars) {
        chunks.push(current);
        current = "";
      }
      current += (current ? "\n\n" : "") + para;
    }
    if (current) chunks.push(current);
    return chunks.flatMap((chunk) =>
      chunk.length <= maxChars ? [chunk] : Array.from({ length: Math.ceil(chunk.length / maxChars) }, (_, i) => chunk.slice(i * maxChars, (i + 1) * maxChars)),
    );
  });
}

/**
 * Group a long document into about `maxChunks` chunks (one or two more when
 * sections don't divide evenly) of at most `maxChars` each, in order, for the
 * summary's map step. If the document is too long even
 * for that, it is first reduced to evenly spaced excerpts.
 */
export function chunkForMap(text: string, maxChars: number, maxChunks: number): string[] {
  const budget = maxChars * maxChunks;
  const source = text.length > budget ? sampleAcross(text, budget, maxChunks * 2) : text;
  const target = Math.min(maxChars, Math.max(6_000, Math.ceil(source.length / maxChunks)));
  const chunks: string[] = [];
  let current = "";
  for (const section of splitIntoSections(source, target)) {
    if (current && current.length + section.length > target) {
      chunks.push(current);
      current = "";
    }
    current += (current ? "\n\n" : "") + section;
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * The most recent conversation that fits in `maxChars`, each message clipped to
 * `perMessage`. Starts with a user message, as every provider requires.
 */
export function trimHistory(messages: AiMessage[], maxChars: number, perMessage = 1_500): AiMessage[] {
  const kept: AiMessage[] = [];
  let used = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    const content = m.content.length > perMessage ? `${m.content.slice(0, perMessage)}…` : m.content;
    if (kept.length && used + content.length > maxChars) break;
    kept.unshift({ role: m.role, content });
    used += content.length;
  }
  while (kept.length && kept[0].role !== "user") kept.shift();
  return kept;
}
