// Home (/home): where login lands, the "Continue" list kept on the device, the header's
// session hint, and the short lists' queries.
import assert from "node:assert/strict";
import test from "node:test";
import { AFTER_LOGIN, safeNext } from "@/lib/auth";
import { getMaterialsByIds, getRecentlySaved } from "@/lib/materials";
import { readRecent, rememberOpened } from "@/lib/recent-materials";
import { SESSION_COOKIE, sessionHintScript } from "@/lib/session-hint";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function useStorage(storage: Pick<Storage, "getItem" | "setItem">) {
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
}
function memoryStorage() {
  const kept = new Map<string, string>();
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
}

test("login lands on Home, unless the page someone came from asked to be returned to", () => {
  assert.equal(AFTER_LOGIN, "/home");
  assert.equal(safeNext(null), "/home");
  assert.equal(safeNext("/materials/abc?tool=quiz"), "/materials/abc?tool=quiz");
  assert.equal(safeNext("//example.com"), "/home");
  assert.equal(safeNext("https://example.com"), "/home");
});

test("opened materials are kept newest first, once each, per account", () => {
  useStorage(memoryStorage());
  for (const n of [1, 2, 3, 2]) rememberOpened("ann", id(n));
  assert.deepEqual(readRecent("ann"), [id(2), id(3), id(1)]);
  assert.deepEqual(readRecent("ben"), []);
  for (let n = 10; n < 30; n++) rememberOpened("ann", id(n));
  assert.equal(readRecent("ann").length, 8);
  assert.equal(readRecent("ann")[0], id(29));
});

test("blocked, full or garbled storage just means no list", () => {
  useStorage({
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("full");
    },
  });
  rememberOpened("ann", id(1));
  assert.deepEqual(readRecent("ann"), []);
  useStorage({ getItem: () => "not json", setItem: () => {} });
  assert.deepEqual(readRecent("ann"), []);
  useStorage({ getItem: () => JSON.stringify(["nope", 3, id(4)]), setItem: () => {} });
  assert.deepEqual(readRecent("ann"), [id(4)]);
});

test("the session cookie is recognised, whole or in parts, and the sign-up code verifier is not one", () => {
  assert.ok(SESSION_COOKIE.test("sb-abcd-auth-token=base64-x"));
  assert.ok(SESSION_COOKIE.test("theme=dark; sb-abcd-auth-token.0=base64-x"));
  assert.ok(!SESSION_COOKIE.test("sb-abcd-auth-token-code-verifier=x"));
  assert.ok(!SESSION_COOKIE.test("theme=dark"));
});

test("the script before first paint marks the page only when the cookie is there", () => {
  for (const [cookie, marked] of [["sb-abcd-auth-token=x", true], ["theme=dark", false]] as const) {
    const attributes: string[] = [];
    const document = { cookie, documentElement: { setAttribute: (name: string) => attributes.push(name) } };
    new Function("document", sessionHintScript)(document);
    assert.deepEqual(attributes, marked ? ["data-session"] : []);
  }
});

// ---- The lists ----

const row = (n: number) => ({
  id: id(n), title: `Material ${n}`, course: "", sector: "Business", material_type: "Lecture", description: "",
  file_path: `u/${n}.pdf`, file_name: `${n}.pdf`, file_size: 10, uploader_id: "u", created_at: "2026-12-01T00:00:00Z",
  visibility: "public", moderation_status: "active", uploader: { full_name: "Ann", role: "student" },
});

/** A query that answers with `data`, whatever is chained onto it. */
function client(data: unknown) {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "order", "limit", "in", "eq"]) query[method] = () => query;
  query.then = (resolve: (result: unknown) => void) => resolve({ data, error: null });
  return { from: () => query } as never;
}

test("recently opened materials keep their order, and ones no longer visible drop out", async () => {
  const found = await getMaterialsByIds(client([row(1), row(3)]), [id(3), id(2), id(1)]);
  assert.deepEqual(found.map((m) => m.title), ["Material 3", "Material 1"]);
  assert.deepEqual(await getMaterialsByIds(client([]), []), []);
});

test("recently saved skips saves that can't be seen any more and stops at the number asked for", async () => {
  const saves = [{ material: row(1) }, { material: null }, { material: row(2) }, { material: row(3) }];
  const found = await getRecentlySaved(client(saves), 2);
  assert.deepEqual(found.map((m) => m.title), ["Material 1", "Material 2"]);
});
