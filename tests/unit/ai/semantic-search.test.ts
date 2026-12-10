// The query side of Browse's meaning search (lib/ai/semantic-search.ts): when anything is sent to the embedding
// model, the per-user limit and the query cache. Everything around it is fake.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createSemanticState, SEMANTIC, semanticSearch, type SemanticDeps } from "@/lib/ai/semantic-search";
import type { MeaningFilters } from "@/lib/browse-semantic";

console.warn = () => {};

const FILTERS: MeaningFilters = { universityId: null, courseId: null, professor: null, year: null, term: null, materialType: null, language: null, sector: null, role: null, date: null, exceptMine: true };

function fake({ ready = true, claim = true } = {}) {
  const calls = { claimed: 0, embedded: [] as string[], searched: 0 };
  let now = 1_000_000;
  const deps: SemanticDeps = {
    ready: async () => ready,
    claimEmbedding: async () => claim && (calls.claimed++, true),
    embed: async (text) => (calls.embedded.push(text), [1, 0]),
    search: async () => (calls.searched++, [{ id: "m", similarity: 0.9 }]),
    now: () => now,
  };
  return { deps, calls, state: createSemanticState(), wait: (ms: number) => (now += ms) };
}

const run = (f: ReturnType<typeof fake>, query: string, user = "u1") => semanticSearch(user, query, FILTERS, f.deps, f.state);

test("a search is embedded as a search query", async () => {
  const f = fake();
  assert.deepEqual(await run(f, "  supply   and demand "), [{ id: "m", similarity: 0.9 }]);
  assert.deepEqual(f.calls.embedded, ["task: search result | query: supply and demand"]);
});

test("nothing is sent for under 3 characters, before there is anything to search, or past the daily cap", async () => {
  for (const [f, query] of [
    [fake(), " ab "],
    [fake({ ready: false }), "supply"],
    [fake({ claim: false }), "supply"],
  ] as const) {
    assert.deepEqual(await run(f, query), []);
    assert.equal(f.calls.embedded.length + f.calls.searched, 0);
  }
  assert.deepEqual((await run(fake(), "자료구")).length, 1, "three Korean characters count");
});

test("the same search is embedded once for 10 minutes, whatever its capitals", async () => {
  const f = fake();
  await run(f, "Supply and demand");
  await run(f, "supply and  DEMAND", "u2");
  assert.equal(f.calls.claimed, 1);
  assert.equal(f.calls.searched, 2);
  f.wait(SEMANTIC.cacheMs);
  await run(f, "supply and demand");
  assert.equal(f.calls.claimed, 2);
});

test("a user gets 20 searches a minute and 100 an hour; others are unaffected", async () => {
  const f = fake();
  for (let i = 0; i < SEMANTIC.perMinute; i++) assert.equal((await run(f, `query ${i}`)).length, 1);
  assert.deepEqual(await run(f, "one more"), []);
  assert.equal(f.calls.claimed, SEMANTIC.perMinute, "a refused search embeds nothing");
  assert.equal((await run(f, "query 1", "u2")).length, 1);
  f.wait(60_000);
  assert.equal((await run(f, "one more")).length, 1);

  for (let i = f.state.searches.get("u1")!.length; i < SEMANTIC.perHour; i++) {
    if (i % 10 === 0) f.wait(60_000);
    assert.equal((await run(f, "again")).length, 1);
  }
  f.wait(60_000);
  assert.deepEqual(await run(f, "again"), [], "the hour's limit");
});

test("any failure gives no matches", async () => {
  const f = fake();
  f.deps.search = async () => {
    throw Object.assign(new Error("boom"), { code: "PGRST202" });
  };
  assert.deepEqual(await run(f, "supply and demand"), []);
});
