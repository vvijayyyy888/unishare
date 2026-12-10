// Splitting a long material's text into overlapping pieces for retrieval, keeping page numbers where the
// text has them. Pure: no server code, no AI.

export interface PageText {
  /** 1-based; null when the text has no page information (page numbers are never invented). */
  page: number | null;
  text: string;
}

export interface Chunk {
  content: string;
  /** The first and last page the chunk covers. Inside the content, "[p. 4]" marks where a new page starts. */
  page: number | null;
  pageEnd: number | null;
}

/** Sizes in tokens: a chunk is filled to the target, never past the maximum, and repeats the end of the one before. */
export const CHUNK_SETTINGS = { targetTokens: 600, maxTokens: 800, overlapTokens: 60 } as const;
export type ChunkSettings = { targetTokens: number; maxTokens: number; overlapTokens: number };

/** A rough token count: about 4 characters a token for Latin text, far fewer for Korean, Chinese and the like. */
function weight(text: string): number {
  const ascii = text.replace(/[^\x00-\x7f]/g, "").length;
  return ascii / 4 + (text.length - ascii) / 1.5;
}
export const estimateTokens = (text: string) => Math.ceil(weight(text));

/** "## Page 3" lines, as the scanned-PDF reader writes them (lib/ai/ocr.ts). */
const PAGE_MARKER = /^#{1,3}[ \t]*Page[ \t]+(\d+)[ \t]*$/gim;

/** A text with page markers, page by page; without them, one part with no page number. */
export function pagesFromMarkers(text: string): PageText[] {
  const parts = text.split(PAGE_MARKER); // [before, "1", first page, "2", second page, …]
  if (parts.length === 1) return [{ page: null, text }];
  const pages: PageText[] = parts[0].trim() ? [{ page: null, text: parts[0] }] : [];
  for (let i = 1; i < parts.length; i += 2) pages.push({ page: Number(parts[i]) || null, text: parts[i + 1] ?? "" });
  return pages;
}

/** One sentence (or, in lists and code, one line): chunks are made of whole ones. */
interface Unit {
  text: string;
  page: number | null;
  tokens: number;
  /** What joins it to the sentence before it: a new paragraph, a new line, a space, or nothing (CJK). */
  gap: string;
}

// After . ! ? … (with a closing quote or bracket) and a space; after CJK full stops; before a list item or heading.
// Captured, so a line break stays a line break when the sentences are put back together.
const SENTENCE_BREAK = /((?<=[.!?…]["'”’)\]]?)\s+|(?<=[。！？])\s*|\n(?=\s*(?:[-*•]|\d+[.)]|#{1,6})\s))/;

type Part = Pick<Unit, "text" | "gap">;

/** A "sentence" too long for any chunk (a table, a wall of text): cut at lines, then between words, then anywhere. */
function fit(text: string, gap: string, s: ChunkSettings): Part[] {
  if (weight(text) <= s.maxTokens) return [{ text, gap }];
  const lines = text.split("\n").filter((l) => l.trim());
  if (lines.length > 1) return lines.flatMap((line, i) => fit(line, i ? "\n" : gap, s));
  const pieces: string[] = [];
  let piece = "";
  let size = 0;
  for (const word of text.split(/(?<=\s)/)) {
    const tokens = weight(word);
    if (piece && size + tokens > s.targetTokens) {
      pieces.push(piece.trim());
      piece = "";
      size = 0;
    }
    piece += word;
    size += tokens;
  }
  if (piece.trim()) pieces.push(piece.trim());
  return pieces
    .flatMap((p) => {
      if (weight(p) <= s.maxTokens) return [p];
      const length = Math.max(1, Math.floor((p.length * s.targetTokens) / weight(p))); // no spaces to cut at
      return Array.from({ length: Math.ceil(p.length / length) }, (_, i) => p.slice(i * length, (i + 1) * length));
    })
    .map((p, i) => ({ text: p, gap: i ? " " : gap }));
}

function toUnits(pages: PageText[], s: ChunkSettings): Unit[] {
  const units: Unit[] = [];
  for (const { page, text } of pages) {
    for (const paragraph of text.split(/\n\s*\n/)) {
      // [sentence, break, sentence, break, …]
      const pieces = paragraph.split(SENTENCE_BREAK);
      let gap = "\n\n";
      for (let i = 0; i < pieces.length; i += 2) {
        const sentence = pieces[i].trim();
        if (!sentence) continue;
        for (const part of fit(sentence, gap, s)) units.push({ ...part, page, tokens: weight(part.text) });
        const after = pieces[i + 1] ?? "";
        gap = after.includes("\n") ? "\n" : after ? " " : "";
      }
    }
  }
  return units;
}

function render(units: Unit[]): Chunk {
  let content = "";
  let current = units[0].page;
  units.forEach((unit, i) => {
    const newPage = i > 0 && unit.page !== null && unit.page !== current;
    content += (i === 0 ? "" : newPage ? `\n\n[p. ${unit.page}] ` : unit.gap) + unit.text;
    current = unit.page ?? current;
  });
  const numbered = units.map((u) => u.page).filter((p): p is number => p !== null);
  return { content, page: numbered[0] ?? null, pageEnd: numbered.at(-1) ?? null };
}

const sum = (units: Unit[]) => units.reduce((total, u) => total + u.tokens, 0);

/** The chunks of one text, in order. Sentences are never cut unless one alone is longer than a chunk. */
export function chunkPages(pages: PageText[], s: ChunkSettings = CHUNK_SETTINGS): Chunk[] {
  const units = toUnits(pages, s);
  const chunks: Chunk[] = [];
  let start = 0;
  while (start < units.length) {
    let end = start;
    let size = 0;
    while (end < units.length && (end === start || (size < s.targetTokens && size + units[end].tokens <= s.maxTokens))) {
      size += units[end].tokens;
      end++;
    }
    // A short tail joins this chunk rather than becoming a tiny one of its own.
    const rest = sum(units.slice(end));
    if (rest && rest < s.overlapTokens * 2 && size + rest <= s.maxTokens) end = units.length;
    chunks.push(render(units.slice(start, end)));
    if (end >= units.length) break;
    // The next chunk begins with the last sentence or two of this one.
    let next = end;
    let overlap = 0;
    while (next - 1 > start) {
      const tokens = units[next - 1].tokens;
      if (overlap + tokens > (overlap === 0 ? s.overlapTokens * 2 : s.overlapTokens)) break;
      overlap += tokens;
      next--;
    }
    start = next;
  }
  return chunks;
}
