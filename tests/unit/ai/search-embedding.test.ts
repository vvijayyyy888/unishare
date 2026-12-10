// The job behind Browse's meaning search (lib/ai/search-embedding.ts) and its backfill: what text is embedded,
// when nothing is sent, retries and the daily cap. The store and the embedding model are fakes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { AiError } from "@/lib/ai/errors";
import { planSearchBackfill, runSearchBackfill } from "@/lib/ai/search-backfill";
import {
  ABOUT_CHARS,
  check,
  embedMaterial,
  searchText,
  sourceHash,
  toSearchMaterial,
  type SearchEmbedDeps,
  type SearchMaterial,
  type SearchRow,
} from "@/lib/ai/search-embedding";

console.warn = () => {};
console.error = () => {};

const material = (changes: Partial<SearchMaterial> = {}): SearchMaterial => ({
  title: "Week 3",
  course: "CS201 Data Structures 자료구조",
  university: "Kyungsung University",
  professor: "Kim Minsu",
  materialType: "Lecture",
  language: "ko",
  description: "Stacks and queues.",
  text: "## Page 1\nA stack is last in, first out.\n## Page 2\nA queue is first in, first out.",
  summary: undefined,
  listed: true,
  ...changes,
});

function fake(of: SearchMaterial | null = material(), { cap = 100, stored = null as string | null, fail = 0 } = {}) {
  const calls = { read: 0, claimed: 0, embedded: [] as string[][], saved: [] as SearchRow[], removed: 0, waits: [] as number[] };
  let failures = fail;
  const deps: SearchEmbedDeps = {
    store: {
      material: async () => (calls.read++, of),
      hash: async () => stored,
      save: async (row) => void calls.saved.push(row),
      remove: async () => void calls.removed++,
      claimEmbeddings: async (n) => calls.claimed + n <= cap && ((calls.claimed += n), true),
    },
    embed: async (texts) => {
      calls.embedded.push(texts);
      if (failures-- > 0) throw new AiError("busy");
      return texts.map(() => [1, 0]);
    },
    sleep: async (ms) => void calls.waits.push(ms),
  };
  return { deps, calls };
}

test("the embedded text names the material and where it belongs, then the start of its text", () => {
  assert.equal(
    searchText(material()),
    "title: Week 3 | text: Course: CS201 Data Structures 자료구조\nUniversity: Kyungsung University\nProfessor: Kim Minsu\nType: Lecture\nLanguage: Korean\n" +
      "Description: Stacks and queues.\nA stack is last in, first out. A queue is first in, first out.",
  );
});

test("missing details are left out, and a long text is cut", () => {
  const text = searchText(material({ course: null, university: null, professor: null, language: null, description: "  ", text: "word ".repeat(50_000) }));
  assert.ok(text.startsWith("title: Week 3 | text: Type: Lecture\nword word"));
  assert.equal(Array.from(text.split("\n")[1]).length, ABOUT_CHARS);
});

test("a saved summary is used instead of the text", () => {
  const summary = { overview: { topic: "Linear data structures", purpose: "Choosing between them" }, sections: [{ heading: "Stacks" }, { heading: "Queues" }] };
  const text = searchText(material({ summary }));
  assert.ok(text.endsWith("\nLinear data structures. Choosing between them. Stacks. Queues"));
  assert.ok(!text.includes("last in, first out"));
  assert.ok(searchText(material({ summary: { unexpected: true } })).includes("last in, first out"), "an unknown shape falls back to the text");
});

test("the course comes from the course list when linked, and only public, active materials are listed", () => {
  const row = { title: "T", course: "typed", material_type: "Other", description: "", extracted_text: null, visibility: "public", moderation_status: "active" };
  assert.equal(toSearchMaterial(row, { code: "CS201", name: "Data Structures", name_ko: "자료구조" }, null).course, "CS201 Data Structures 자료구조");
  assert.equal(toSearchMaterial(row, null, null).course, "typed");
  assert.equal(toSearchMaterial(row, null, null).listed, true);
  assert.equal(toSearchMaterial({ ...row, visibility: "private" }, null, null).listed, false);
  assert.equal(toSearchMaterial({ ...row, moderation_status: "hidden" }, null, null).listed, false);
});

test("a new or changed material is embedded once and saved", async () => {
  const { deps, calls } = fake();
  assert.equal(await embedMaterial("m1", deps), "embedded");
  assert.equal(calls.claimed, 1);
  assert.deepEqual(calls.embedded, [[searchText(material())]]);
  assert.deepEqual(calls.saved, [{ material_id: "m1", embedding: "[1,0]", source_hash: sourceHash(searchText(material())) }]);
});

test("an unchanged one is skipped", async () => {
  const { deps, calls } = fake(material(), { stored: sourceHash(searchText(material())) });
  assert.equal(await embedMaterial("m1", deps), "unchanged");
  assert.equal(calls.claimed + calls.embedded.length + calls.saved.length, 0);
});

test("a private material is never sent, and what was stored for it is removed", async () => {
  const { deps, calls } = fake(material({ listed: false }));
  assert.equal(await embedMaterial("m1", deps), "unlisted");
  assert.equal(calls.removed, 1);
  assert.equal(calls.claimed + calls.embedded.length, 0);
});

test("nothing is sent once today's cap is used up", async () => {
  const { deps, calls } = fake(material(), { cap: 0 });
  assert.equal(await embedMaterial("m1", deps), "limit");
  assert.equal(calls.embedded.length, 0);
});

test("a failed request is tried twice more, then given up", async () => {
  const twice = fake(material(), { fail: 2 });
  assert.equal(await embedMaterial("m1", twice.deps), "embedded");
  assert.deepEqual(twice.calls.waits, [2_000, 15_000]);
  assert.equal(twice.calls.claimed, 1);

  const always = fake(material(), { fail: 9 });
  assert.equal(await embedMaterial("m2", always.deps), "failed");
  assert.equal(always.calls.embedded.length, 3);
  assert.equal(always.calls.saved.length, 0);
});

test("before the migration nothing is sent", async () => {
  const { deps, calls } = fake();
  deps.store.hash = async () => check("read embedding", { data: null, error: { code: "PGRST205", message: "no such table" } });
  assert.equal(await embedMaterial("m1", deps), "unavailable");
  assert.equal(calls.claimed + calls.embedded.length, 0);
});

test("an edit that arrives during a run gets one more run, not a parallel one", async () => {
  const { deps, calls } = fake();
  const [first, second] = await Promise.all([embedMaterial("m3", deps), embedMaterial("m3", deps)]);
  assert.deepEqual([first, second], ["embedded", "queued"]);
  assert.equal(calls.read, 2);
});

test("the backfill plan lists public materials that are new or changed", () => {
  const plan = planSearchBackfill([
    { id: "new", material: material(), storedHash: null },
    { id: "done", material: material(), storedHash: sourceHash(searchText(material())) },
    { id: "changed", material: material({ title: "Week 4" }), storedHash: sourceHash(searchText(material())) },
    { id: "private", material: material({ listed: false }), storedHash: null },
  ]);
  assert.deepEqual(
    plan.todo.map((t) => t.id),
    ["new", "changed"],
  );
  assert.equal(plan.upToDate, 1);
  assert.equal(plan.unlisted, 1);
  assert.equal(plan.requests, 1);
  assert.ok(plan.tokens > 0 && plan.dollars > 0 && plan.dollars < 0.001);
});

test("the backfill embeds in batches of 20 and stops at the daily cap", async () => {
  const todo = planSearchBackfill(Array.from({ length: 45 }, (_, i) => ({ id: `m${i}`, material: material({ title: `T${i}` }), storedHash: null }))).todo;
  const { deps, calls } = fake(material(), { cap: 40 });
  const done = await runSearchBackfill(todo, deps, () => {});
  assert.deepEqual(done, { embedded: 40, failed: 0, stopped: "limit" });
  assert.deepEqual(
    calls.embedded.map((batch) => batch.length),
    [20, 20],
  );
  assert.equal(calls.saved.length, 40);
});
