// The parts of a long material the tutor is given for one question: how many fit, how they are labelled, and
// which pages an answer cites from them. Pure: no server code, no AI.

import type { Citation } from "../types";

export interface Excerpt {
  /** Position in the material (files in their order, then the text). */
  chunkIndex: number;
  /** The file it comes from; null for a material saved before files had their own rows. */
  fileId: string | null;
  /** Given only when the material has several files, so a page number is unambiguous. */
  fileName?: string;
  page: number | null;
  pageEnd: number | null;
  content: string;
}

/** The most page citations shown under one answer. */
export const MAX_CITATIONS = 8;

/** The best excerpts that fit in `budget` characters (`ranked`: best first), back in the material's order. */
export function fitExcerpts(ranked: Excerpt[], budget: number): Excerpt[] {
  const kept: Excerpt[] = [];
  let used = 0;
  for (const excerpt of ranked) {
    const size = excerpt.content.length + 60; // the label and blank lines
    if (used + size > budget) continue;
    kept.push(excerpt);
    used += size;
  }
  // A small budget (some providers) that not even one fits: the best one, cut to size.
  if (!kept.length && ranked.length) kept.push({ ...ranked[0], content: ranked[0].content.slice(0, Math.max(0, budget - 60)) });
  return kept.sort((a, b) => a.chunkIndex - b.chunkIndex);
}

const pageLabel = ({ page, pageEnd }: Excerpt) => (page === null ? null : pageEnd && pageEnd !== page ? `pp. ${page}–${pageEnd}` : `p. ${page}`);

/** The excerpts as the model reads them, each under a label like "[Excerpt 2 · p. 14]". */
export function excerptBlock(excerpts: Excerpt[]): string {
  return excerpts
    .map((e, i) => `[${[`Excerpt ${i + 1}`, e.fileName?.replace(/[[\]\r\n]+/g, " "), pageLabel(e)].filter(Boolean).join(" · ")}]\n${e.content}`)
    .join("\n\n");
}

/** Every page number an answer refers to: "p. 14", "pp. 3–5", "page 14", "pages 3 and 5". */
export function citedPages(answer: string): number[] {
  const pages = new Set<number>();
  for (const match of answer.matchAll(/\b(?:pp?\.|pages?)[ \t]*(\d{1,4})((?:[ \t]*(?:[-–—]|,|&|and\b|to\b)[ \t]*\d{1,4})*)/gi)) {
    let previous = Number(match[1]);
    pages.add(previous);
    for (const [, joiner, digits] of match[2].matchAll(/([-–—]|,|&|and|to)[ \t]*(\d{1,4})/gi)) {
      const n = Number(digits);
      const range = !/^(?:,|&|and)$/i.test(joiner) && n > previous && n - previous <= 20;
      for (let p = range ? previous + 1 : n; p <= n; p++) pages.add(p);
      previous = n;
    }
  }
  return [...pages].sort((a, b) => a - b);
}

/** The cited pages that really are in the excerpts the model was given; anything else is not shown. */
export function citationsFor(answer: string, excerpts: Excerpt[]): Citation[] {
  const citations: Citation[] = [];
  for (const page of citedPages(answer)) {
    const files = new Map<string, Excerpt>();
    for (const e of excerpts) if (e.page !== null && page >= e.page && page <= (e.pageEnd ?? e.page)) files.set(e.fileId ?? "", e);
    const matches = [...files.values()];
    // The same page number in two files: the file the answer names, otherwise both.
    const named = matches.filter((e) => e.fileName && answer.includes(e.fileName));
    for (const e of named.length ? named : matches) {
      // The name is only shown (and the saved chat limits how much a message's citations can take up).
      const file = e.fileName && Array.from(e.fileName).slice(0, 80).join("");
      citations.push({ page, ...(e.fileId ? { fileId: e.fileId } : {}), ...(file ? { file } : {}) });
    }
  }
  return citations.slice(0, MAX_CITATIONS);
}
