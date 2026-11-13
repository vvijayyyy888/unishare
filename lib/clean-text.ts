// Tidy text extracted from PDFs before the study tools read it.
//
// PDF text arrives as visual lines: sentences are wrapped across lines, running
// headers/footers and page numbers repeat on every page, and headings are just
// short lines. This turns it back into paragraphs (and "## " headings) without
// touching documents that are already structured.

const STRUCTURAL = /^(#{1,6}\s|[-*•]\s|\d+[.)]\s)/;
const ENDS_SENTENCE = /[.!?:;)"”]$/;

/**
 * A row of a table: "| a | b |" (from Word/PowerPoint extraction), columns split
 * by wide gaps or tabs, or mostly numbers. Kept on its own line, never merged
 * into a paragraph or mistaken for a page header.
 */
function isTableRow(line: string): boolean {
  if (/^\|.*\|$/.test(line)) return true;
  if ((line.match(/\S(?: {2,}|\t)\S/g) ?? []).length >= 1 && line.length <= 160) return true;
  const tokens = line.split(/\s+/).filter(Boolean);
  const numeric = tokens.filter((t) => /^[-−+]?\d+(?:[.,]\d+)*%?$/.test(t)).length;
  // More numbers than words ("Copper 1.68 0.0039"), so "Page 1 of 3" doesn't count.
  return numeric >= 2 && numeric > tokens.length - numeric;
}

/** Short lines with words, repeated on many pages (after ignoring numbers), are headers/footers. */
function repeatedFurniture(lines: string[]): Set<string> {
  const counts = new Map<string, number>();
  for (const line of lines) {
    const key = shape(line);
    if (key && line.length <= 80 && /\p{L}{2,}/u.test(line) && !isTableRow(line.trim())) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return new Set([...counts].filter(([, n]) => n >= 3).map(([k]) => k));
}

/** Garbled letter-spaced text from decorative PDF fonts: "I ntroduct I on to c omputer n etworks". */
function letterSpaced(line: string): boolean {
  const tokens = line.split(/\s+/).filter(Boolean);
  const singles = tokens.filter((t) => /^[A-Za-z]$/.test(t) && t !== "a" && t !== "A").length;
  return tokens.length >= 4 && singles / tokens.length >= 0.3;
}

const shape = (line: string) => line.trim().replace(/\d+/g, "#").replace(/\s+/g, " ");

/** "10.3.4 Wide Area Network (WAN)" → "Wide Area Network (WAN)". */
const NUMBERED_HEADING = /^\d+(?:\.\d+)+\s+([A-Z][^.!?]{2,80})$/;

function looksLikeHeading(line: string, prev: string | undefined, next: string | undefined): boolean {
  const words = line.split(/\s+/);
  if (words.length > 6 || ENDS_SENTENCE.test(line) || !/^[A-Z]/.test(line)) return false;
  // Figure captions and diagram labels ("Modem Modem") are not headings.
  if (/^(figure|fig\.|table)\b/i.test(line) || /\b(\w{3,})\s+\1\b/i.test(line)) return false;
  const capitalised = words.filter((w) => /^[A-Z0-9]/.test(w)).length;
  const prevEnds = !prev || !prev.trim() || ENDS_SENTENCE.test(prev.trim());
  return capitalised / words.length >= 0.6 && prevEnds && !!next && /^[A-Z]/.test(next.trim());
}

export function cleanExtractedText(text: string): string {
  const raw = text.replace(/\r\n?/g, "\n").split("\n");
  const furniture = repeatedFurniture(raw.filter((l) => l.trim() && !STRUCTURAL.test(l.trim())));
  const tableRows = new Set(raw.map((l) => l.trim()).filter(isTableRow));
  const lines = raw
    .map((l) => l.trim())
    .filter((l) => tableRows.has(l) || (!furniture.has(shape(l)) && !/^\d{1,4}$/.test(l) && !letterSpaced(l)));

  // Already structured (markdown-style headings or lists, few wrapped lines): leave as is.
  const prose = lines.filter((l) => l && !STRUCTURAL.test(l) && !tableRows.has(l));
  const wrapped = prose.filter((l) => !ENDS_SENTENCE.test(l)).length;
  if (prose.length < 4 || wrapped / prose.length < 0.4) return lines.join("\n");

  const out: string[] = [];
  let paragraph = "";
  const flush = () => {
    if (paragraph) out.push(paragraph, "");
    paragraph = "";
  };
  lines.forEach((line, i) => {
    if (!line) return flush();
    if (STRUCTURAL.test(line) || tableRows.has(line)) {
      flush();
      out.push(line);
      return;
    }
    const numbered = line.match(NUMBERED_HEADING);
    if (numbered && numbered[1].split(/\s+/).length <= 10) {
      flush();
      out.push(`## ${numbered[1].trim()}`);
      return;
    }
    if (looksLikeHeading(line, lines[i - 1], lines[i + 1])) {
      flush();
      out.push(`## ${line}`);
      return;
    }
    if (!paragraph) paragraph = line;
    else if (/[a-z]-$/.test(paragraph) && /^[a-z]/.test(line)) paragraph = paragraph.slice(0, -1) + line; // "pro-" + "cess"
    else paragraph += ` ${line}`;
  });
  flush();
  return joinPageBreaks(out).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * A paragraph that stops mid-sentence and a following paragraph that starts in
 * lower case are one sentence split by a page break (whose header was removed).
 */
function joinPageBreaks(blocks: string[]): string[] {
  const out: string[] = [];
  for (const block of blocks) {
    if (!block) {
      out.push(block);
      continue;
    }
    // Find the previous non-empty block.
    let prev = out.length - 1;
    while (prev >= 0 && !out[prev]) prev--;
    const before = prev >= 0 ? out[prev] : "";
    const isProse = (b: string) => b && !STRUCTURAL.test(b) && !isTableRow(b);
    if (isProse(before) && isProse(block) && !ENDS_SENTENCE.test(before) && /^[a-z]/.test(block)) {
      out[prev] = `${before} ${block}`;
      out.length = prev + 1; // drop the blank line(s) between them
      continue;
    }
    out.push(block);
  }
  return out;
}
