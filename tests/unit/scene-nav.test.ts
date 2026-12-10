// The sidebar stub inside each of the ten landing feature scenes ("See it up close") must be
// the app's real sidebar: the same items, in the same order, with the same labels and icons
// (components/SidebarNav.tsx is the source), and the item that belongs to the scene
// highlighted. The one exception is "Home" (the signed-in start page), which the scenes leave
// out. Every scene is rendered to HTML here (no browser, no build) and its sidebar is compared
// with the real sidebar's source text.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SCENES } from "@/components/landing/scenes/registry";
import { timeline } from "@/components/landing/scenes/timeline-core";
import { landing, type FeatureId } from "@/lib/landing";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** An icon shape (<path>, <rect> or <circle>) as text that doesn't depend on how it was written: its name and its attributes, sorted. */
const shapeOf = (tag: string) => `${tag.match(/^<(\w+)/)?.[1]} ${[...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => `${m[1]}=${m[2]}`).sort().join(" ")}`;
const shapesIn = (text: string) => (text.match(/<(?:path|rect|circle)\b[^>]*>/g) ?? []).map(shapeOf);

/** The real sidebar's items the scenes show (all but Home), read from its source: [label, icon shapes], in order. */
function realItems() {
  const source = readFileSync(join(ROOT, "components", "SidebarNav.tsx"), "utf8").replace(/\r\n/g, "\n");
  const from = source.search(/const ITEMS/);
  assert.ok(from >= 0, "the real sidebar's list was not found");
  return source
    .slice(from, source.indexOf("\n];", from))
    .split(/\n {2}\{\n {4}id:/)
    .slice(1)
    .map((part) => ({ label: part.match(/label:\s*"([^"]+)"/)?.[1], shapes: shapesIn(part) }))
    .filter((item) => item.label !== "Home");
}

/** A scene's sidebar as rendered: each item's label, whether it is highlighted, and its icon shapes. */
function renderedItems(id: FeatureId) {
  const entry = SCENES[id];
  const html = renderToStaticMarkup(createElement(entry.Component, { t: timeline(entry.duration, entry.steps), labels: [...landing.motion.scenes[id].labels] }));
  const side = html.match(/<aside class="sc-side"[^>]*>([\s\S]*?)<\/aside>/)?.[1];
  assert.ok(side, `${id}: the scene has no sidebar`);
  return [...side.matchAll(/<span class="sc-nav"( data-active="")?>([\s\S]*?)<\/span>/g)].map((m) => ({ label: m[2].split("</svg>")[1], active: !!m[1], shapes: shapesIn(m[2]) }));
}

/**
 * The item each scene belongs to. The real sidebar keeps Browse highlighted on a material
 * opened from Browse (activeFor() in components/SidebarNav.tsx), so the scenes that show a
 * material page (the AI tools, and the public/private and report example) stay on Browse.
 */
const BELONGS_TO: Record<FeatureId, string> = {
  browse: "Browse",
  upload: "Upload",
  summary: "Browse",
  quiz: "Browse",
  mindmap: "Browse",
  concepts: "Browse",
  tutor: "Browse",
  library: "Library",
  convert: "Convert files",
  visibility: "Browse",
};

const real = realItems();
const ids = Object.keys(landing.motion.scenes) as FeatureId[];

test("the real sidebar's items are found (so this test can't pass by comparing nothing)", () => {
  assert.deepEqual(
    real.map((i) => i.label),
    ["Browse", "Books", "Library", "My uploads", "Upload", "Convert files"],
  );
  assert.ok(real.every((i) => i.shapes.length > 0), "an item has no icon");
});

test("all ten feature scenes are covered", () => {
  assert.equal(ids.length, 10);
  assert.deepEqual(Object.keys(SCENES).sort(), [...ids].sort());
  assert.deepEqual(Object.keys(BELONGS_TO).sort(), [...ids].sort());
});

for (const id of ids) {
  test(`${id} scene: its sidebar has the real sidebar's items, order, labels and icons, with ${BELONGS_TO[id]} highlighted`, () => {
    const items = renderedItems(id);
    assert.deepEqual(
      items.map((i) => i.label),
      real.map((i) => i.label),
      "labels or order differ from the real sidebar",
    );
    items.forEach((item, i) => assert.deepEqual(item.shapes, real[i].shapes, `${item.label}: the icon differs from the real sidebar's`));
    assert.deepEqual(
      items.filter((i) => i.active).map((i) => i.label),
      [BELONGS_TO[id]],
      "exactly the scene's own item must be highlighted",
    );
  });
}
