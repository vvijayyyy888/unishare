// lib/account-deletion.ts: the steps the server runs to delete an account, with fake storage and a fake
// database holding two people's things. Nothing real is deleted here. (The SQL that removes the data is
// tested in tests/db/settings-feedback.test.mjs.)
import assert from "node:assert/strict";
import { test } from "node:test";
import { deleteAccount, MAX_DELETION_ATTEMPTS_PER_HOUR, type DeletionDeps, type DeletionUser } from "@/lib/account-deletion";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const NOW = Date.parse("2026-12-03T12:00:00Z");

function world(user: DeletionUser | null, overrides: Partial<DeletionDeps> = {}) {
  const calls: string[] = [];
  const files = new Set([`${A}/m1/notes.pdf`, `${A}/m1/notes.pdf.preview.pdf`, `${A}/m2/slides.pptx`, `${B}/m3/book.pdf`]);
  const data = new Set([A, B]);
  const users = new Set([A, B]);
  let attempts = 0;
  const deps: DeletionDeps = {
    user,
    noteAttempt: async () => (calls.push("noteAttempt"), ++attempts),
    verifyPassword: async (_email, password) => (calls.push("verifyPassword"), password === "right password"),
    // A sloppy listing that also returns someone else's file: the core must only keep the user's own.
    listFiles: async (id) => (calls.push("listFiles"), [...files].filter((f) => f.startsWith(`${id}/`)).concat(`${B}/m3/book.pdf`)),
    deleteData: async (id) => (calls.push("deleteData"), data.delete(id)),
    removeFiles: async (paths) => {
      calls.push("removeFiles");
      for (const p of paths) files.delete(p);
    },
    deleteAuthUser: async (id) => (calls.push("deleteAuthUser"), users.delete(id), undefined),
    now: () => NOW,
    ...overrides,
  };
  return { deps, calls, files, data, users };
}

const passwordUser: DeletionUser = { id: A, email: "a@example.com", hasPassword: true, lastSignInAt: "2026-11-01T00:00:00Z" };
const googleUser = (minutesAgo: number): DeletionUser => ({ id: A, email: "a@example.com", hasPassword: false, lastSignInAt: new Date(NOW - minutesAgo * 60_000).toISOString() });

test("no session: refused (401), and nothing is touched", async () => {
  const w = world(null);
  const r = await deleteAccount({ confirm: "DELETE", password: "right password" }, w.deps);
  assert.equal(r.status, 401);
  assert.deepEqual(w.calls, []);
});

test("the confirmation must be the email address (any capitals) or DELETE", async () => {
  let w = world(passwordUser);
  assert.equal((await deleteAccount({ confirm: "delete", password: "right password" }, w.deps)).status, 400);
  assert.ok(!w.calls.includes("deleteData"));
  w = world(passwordUser);
  assert.equal((await deleteAccount({ confirm: " A@Example.COM ", password: "right password" }, w.deps)).status, 200);
  w = world(passwordUser);
  assert.equal((await deleteAccount({ confirm: "DELETE", password: "right password" }, w.deps)).status, 200);
});

test("fresh authentication: a wrong or missing password is refused (403) before anything is deleted", async () => {
  for (const password of ["wrong password", "", undefined]) {
    const w = world(passwordUser);
    const r = await deleteAccount({ confirm: "DELETE", password }, w.deps);
    assert.equal(r.status, 403);
    assert.ok(!w.calls.includes("listFiles") && !w.calls.includes("deleteData") && !w.calls.includes("deleteAuthUser"), w.calls.join());
    assert.equal(w.files.size, 4);
  }
});

test("fresh authentication without a password (Google): a sign-in within 10 minutes", async () => {
  let w = world(googleUser(25));
  let r = await deleteAccount({ confirm: "DELETE" }, w.deps);
  assert.equal(r.status, 403);
  assert.ok("code" in r.body && r.body.code === "reauth");
  w = world(googleUser(5));
  r = await deleteAccount({ confirm: "DELETE" }, w.deps);
  assert.equal(r.status, 200);
});

test("attempts are limited (429 after the limit, without checking the password)", async () => {
  const w = world(passwordUser, { noteAttempt: async () => MAX_DELETION_ATTEMPTS_PER_HOUR + 1 });
  const r = await deleteAccount({ confirm: "DELETE", password: "right password" }, w.deps);
  assert.equal(r.status, 429);
  assert.ok(!w.calls.includes("verifyPassword"));
});

test("success: data, then files, then the sign-in; only this user's, never anyone else's", async () => {
  const w = world(passwordUser);
  const r = await deleteAccount({ confirm: "DELETE", password: "right password" }, w.deps);
  assert.equal(r.status, 200);
  assert.deepEqual(w.calls, ["noteAttempt", "verifyPassword", "listFiles", "deleteData", "removeFiles", "deleteAuthUser"]);
  assert.deepEqual([...w.files], [`${B}/m3/book.pdf`], "the other user's file stays");
  assert.deepEqual([...w.data], [B], "the other user's data stays");
  assert.deepEqual([...w.users], [B], "the other user's sign-in stays");
});

test("if files can't be removed, the sign-in stays so it can be retried (and says so)", async () => {
  const w = world(passwordUser, {
    removeFiles: async () => {
      throw new Error("storage down");
    },
  });
  const r = await deleteAccount({ confirm: "DELETE", password: "right password" }, w.deps);
  assert.equal(r.status, 500);
  assert.ok("code" in r.body && r.body.code === "files_left");
  assert.ok(w.users.has(A));
});

test("if the file list can't be read, nothing is deleted", async () => {
  const w = world(passwordUser, {
    listFiles: async () => {
      throw new Error("storage down");
    },
  });
  const r = await deleteAccount({ confirm: "DELETE", password: "right password" }, w.deps);
  assert.equal(r.status, 500);
  assert.ok(w.data.has(A) && w.users.has(A));
});
