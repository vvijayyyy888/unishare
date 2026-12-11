// The browser's side of saving its timezone (lib/timezone-sync.ts): when it is sent, and that a zone
// the server turns down is remembered and not sent again. The server and the storage are fakes.
import assert from "node:assert/strict";
import test from "node:test";
import { REJECTED_ZONE_KEY, saveTimeZone } from "@/lib/timezone-sync";

function fake(status = 200) {
  const server = { status };
  const sent: string[] = [];
  const stored = new Map<string, string>();
  const store = () => ({ getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) });
  const send = async (zone: string) => (sent.push(zone), { ok: server.status < 300, status: server.status });
  return { server, sent, stored, send, save: (here: string, saved = "UTC") => saveTimeZone(here, saved, send, store) };
}

test("the zone is sent only when it differs from the saved one", async () => {
  const { sent, save } = fake();
  assert.equal(await save("UTC"), false);
  assert.equal(await save(""), false);
  assert.equal(await save("Asia/Seoul"), true);
  assert.deepEqual(sent, ["Asia/Seoul"]);
});

test("a zone the server rejects is remembered and not sent again; a different one is", async () => {
  const { server, sent, stored, save } = fake(400);
  assert.equal(await save("Etc/Unknown"), false);
  assert.equal(stored.get(REJECTED_ZONE_KEY), "Etc/Unknown");
  assert.equal(await save("Etc/Unknown"), false);
  assert.equal(await save("Etc/Unknown"), false);
  assert.deepEqual(sent, ["Etc/Unknown"], "sent once");
  server.status = 200;
  assert.equal(await save("Asia/Seoul"), true);
  assert.deepEqual(sent, ["Etc/Unknown", "Asia/Seoul"]);
});

test("a failure that may pass is not remembered", async () => {
  for (const status of [401, 429, 500, 503]) {
    const { sent, stored, save } = fake(status);
    assert.equal(await save("Asia/Seoul"), false);
    assert.equal(await save("Asia/Seoul"), false);
    assert.equal(sent.length, 2, `${status}: tried again`);
    assert.equal(stored.size, 0);
  }
});

test("blocked or full storage breaks nothing: the zone is just sent", async () => {
  const { server, sent, send } = fake(400);
  const blocked = () => {
    throw new Error("SecurityError");
  };
  const full = () => ({
    getItem: () => null,
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  });
  assert.equal(await saveTimeZone("Etc/Unknown", "UTC", send, blocked), false);
  assert.equal(await saveTimeZone("Etc/Unknown", "UTC", send, full), false);
  server.status = 200;
  assert.equal(await saveTimeZone("Asia/Seoul", "UTC", send, blocked), true);
  assert.equal(sent.length, 3);
});
