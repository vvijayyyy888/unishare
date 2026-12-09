// The page arithmetic of the material viewer's modes (lib/viewer-mode.ts): spreads, Previous and
// Next, which page counts as current while scrolling, and the remembered choice.
import assert from "node:assert/strict";
import test from "node:test";
import { currentHorizontal, currentVertical, pagesNear, pagesShown, readViewMode, saveViewMode, stepTarget, VIEW_MODE_KEY, type Span } from "@/lib/viewer-mode";

/** `count` pages of `size` pixels with an 8px gap. */
const spans = (count: number, size: number): Span[] => Array.from({ length: count }, (_, i) => ({ start: i * (size + 8), size }));

test("a spread holds pages 1–2, 3–4, …, and a last odd page stands alone", () => {
  assert.deepEqual(pagesShown("spread", 4, 5), [3, 4]);
  assert.deepEqual(pagesShown("spread", 5, 5), [5]);
  assert.deepEqual(pagesShown("single", 4, 5), [4]);
});

test("Previous and Next move by one page, or by two in a spread, and stop at the ends", () => {
  assert.equal(stepTarget("single", 3, 5, 1), 4);
  assert.equal(stepTarget("single", 5, 5, 1), null);
  assert.equal(stepTarget("spread", 4, 5, 1), 5);
  assert.equal(stepTarget("spread", 5, 5, -1), 3);
  assert.equal(stepTarget("spread", 2, 5, -1), null);
});

test("scrolling down, the current page is the one at the top, and the last one at the very end", () => {
  const pages = spans(5, 300);
  const max = pages[4].start + 300 - 700;
  assert.equal(currentVertical(pages, pages[2].start, 700, max), 3, "jumped to page 3");
  assert.equal(currentVertical(pages, pages[2].start + 200, 700, max), 4, "most of page 3 has gone");
  assert.equal(currentVertical(pages, max, 700, max), 5);
  assert.equal(currentVertical(pages, 0, 700, max), 1);
});

test("scrolling sideways, the current page is the one nearest the middle", () => {
  const pages = spans(4, 400);
  assert.equal(currentHorizontal(pages, 0, 400), 1);
  assert.equal(currentHorizontal(pages, pages[2].start, 400), 3);
});

test("only pages within a screenful are drawn", () => {
  // Page 51 is at the top: one page behind it and one ahead are drawn too.
  assert.deepEqual(pagesNear(spans(100, 500), 50 * 508, 500), [50, 52]);
});

test("the mode defaults to vertical, ignores bad values and survives blocked storage", () => {
  const store = new Map<string, string>([[VIEW_MODE_KEY, "sideways"]]);
  let blocked = false;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => {
        if (blocked) throw new Error("blocked");
        return store.get(k) ?? null;
      },
      setItem: (k: string, v: string) => {
        if (blocked) throw new Error("blocked");
        store.set(k, v);
      },
    },
  });
  assert.equal(readViewMode(), "vertical");
  store.set(VIEW_MODE_KEY, "horizontal");
  assert.equal(readViewMode(), "horizontal");
  blocked = true;
  assert.equal(readViewMode(), "vertical");
  saveViewMode("spread");
  assert.equal(readViewMode(), "spread", "kept for this visit");
});
