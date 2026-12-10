// Splitting a long material for the tutor's search (lib/ai/chunking.ts). Pure: nothing here calls a model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CHUNK_SETTINGS, chunkPages, estimateTokens, pagesFromMarkers, type Chunk } from "@/lib/ai/chunking";

const sentence = (page: number, n: number) =>
  `Sentence ${n} on page ${page} explains one more detail of topic ${page}, with enough words that the page has something to say.`;
const PAGES = Array.from({ length: 6 }, (_, p) => ({
  page: p + 1,
  text: Array.from({ length: 18 }, (_, n) => sentence(p + 1, n + 1)).join(" "),
}));
const ALL = PAGES.flatMap(({ page }) => Array.from({ length: 18 }, (_, n) => sentence(page, n + 1)));

const pagesIn = (chunk: Chunk) => [...chunk.content.matchAll(/ on page (\d+) /g)].map((m) => Number(m[1]));

test("a six-page text: whole sentences, page numbers kept, each chunk repeating the end of the one before", (t) => {
  const chunks = chunkPages(PAGES);
  t.diagnostic(`6 pages, ${estimateTokens(ALL.join(" "))} tokens → ${chunks.length} chunks:`);
  for (const [i, c] of chunks.entries()) t.diagnostic(`  chunk ${i}: pages ${c.page}–${c.pageEnd}, ${estimateTokens(c.content)} tokens`);

  assert.ok(chunks.length >= 4 && chunks.length <= 7, `${chunks.length} chunks`);
  for (const [i, chunk] of chunks.entries()) {
    assert.ok(estimateTokens(chunk.content) <= CHUNK_SETTINGS.maxTokens + 20, "no chunk is much past the maximum");
    if (i < chunks.length - 1) assert.ok(estimateTokens(chunk.content) >= 500, "chunks before the last are filled");
    // Never cut inside a sentence.
    assert.match(chunk.content, /^(\[p\. \d+\] )?Sentence \d+ on page/);
    assert.ok(chunk.content.endsWith("something to say."), chunk.content.slice(-40));
    const pages = pagesIn(chunk);
    assert.deepEqual([chunk.page, chunk.pageEnd], [Math.min(...pages), Math.max(...pages)]);
    // Where a new page starts inside a chunk, the text says so.
    for (const page of new Set(pages.slice(1))) {
      if (page !== chunk.page) assert.ok(chunk.content.includes(`[p. ${page}] Sentence 1 on page ${page}`), `page ${page} is marked`);
    }
  }
  for (const s of ALL) assert.ok(chunks.some((c) => c.content.includes(s)), `missing: ${s}`);
  for (let i = 1; i < chunks.length; i++) {
    const first = chunks[i].content.match(/Sentence .*?something to say\./)![0];
    const repeated = chunks[i - 1].content.indexOf(first);
    assert.ok(repeated >= 0, "the next chunk starts inside the one before");
    const overlap = estimateTokens(chunks[i - 1].content.slice(repeated));
    assert.ok(overlap >= 20 && overlap <= 2 * CHUNK_SETTINGS.overlapTokens, `${overlap} tokens of overlap`);
  }
});

test("page markers from text recognition give page numbers; without them there are none", () => {
  const scanned = "## Page 1\n\nFirst page.\n\n## Page 2\n\nSecond page.";
  assert.deepEqual(pagesFromMarkers(scanned).map((p) => [p.page, p.text.trim()]), [[1, "First page."], [2, "Second page."]]);
  assert.deepEqual(pagesFromMarkers("Just text.\n\n## Overview\n\nMore."), [{ page: null, text: "Just text.\n\n## Overview\n\nMore." }]);

  const chunks = chunkPages([{ page: null, text: ALL.join(" ") }]);
  assert.ok(chunks.length >= 4);
  for (const c of chunks) {
    assert.deepEqual([c.page, c.pageEnd], [null, null], "page numbers are never invented");
    assert.ok(!c.content.includes("[p."));
  }
});

test("lists and headings stay whole lines; text without spaces or stops is still cut to size", () => {
  const list = Array.from({ length: 80 }, (_, i) => `- point ${i} about the exam and what to remember from it`).join("\n");
  for (const c of chunkPages([{ page: 1, text: `## Checklist\n${list}` }])) {
    for (const line of c.content.split("\n")) assert.match(line.trim(), /^(## Checklist|- point \d+ about the exam and what to remember from it|)$/);
  }

  const korean = "정렬 알고리즘은 목록의 항목을 순서대로 배열한다。".repeat(200);
  const cjk = chunkPages([{ page: null, text: korean }]);
  assert.ok(cjk.length > 3);
  assert.ok(cjk.every((c) => estimateTokens(c.content) <= CHUNK_SETTINGS.maxTokens + 20));

  const wall = chunkPages([{ page: null, text: "x".repeat(20_000) }]);
  assert.ok(wall.length > 1);
  assert.ok(wall.every((c) => estimateTokens(c.content) <= CHUNK_SETTINGS.maxTokens + 20));
});
