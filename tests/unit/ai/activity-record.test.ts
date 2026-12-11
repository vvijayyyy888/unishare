// recordActivity (lib/record-activity.ts) against a small stand-in for Supabase on this machine:
// the day it sends, and that it never throws or makes the caller wait. In this folder because the
// module is server-only (these tests run with the react-server condition); no AI is involved.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { dayInTimeZone } from "@/lib/activity";

const requests: { method: string; url: string; body: string }[] = [];
let fail = false;

const server = createServer((req, res) => {
  let body = "";
  req.on("data", (chunk) => (body += chunk));
  req.on("end", () => {
    requests.push({ method: req.method!, url: req.url!, body });
    res.setHeader("Content-Type", "application/json");
    if (fail) {
      res.statusCode = 500;
      res.end(JSON.stringify({ code: "XX000", message: "secret detail about user-1" }));
    } else if (req.url!.startsWith("/rest/v1/user_settings")) {
      res.end(JSON.stringify([{ timezone: "Pacific/Kiritimati" }]));
    } else {
      res.statusCode = 204;
      res.end();
    }
  });
});

const warnings: string[] = [];
console.warn = (...args: unknown[]) => void warnings.push(args.join(" "));

async function waitFor(check: () => boolean, ms = 3_000) {
  const until = Date.now() + ms;
  while (!check()) {
    if (Date.now() > until) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 10));
  }
}

// The Supabase address is read when the module loads, so it is set first.
const load = async () => {
  if (!server.listening) await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${port}`;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
  return (await import("@/lib/record-activity")).recordActivity;
};

after(() => {
  server.closeAllConnections();
  server.close();
});

test("recordActivity returns at once and counts one thing on the user's own date", async () => {
  const recordActivity = await load();
  assert.equal(recordActivity("user-1", "tutor"), undefined);
  assert.equal(requests.length, 0, "the caller doesn't wait for anything");
  await waitFor(() => requests.some((r) => r.url.includes("/rpc/record_activity")));
  const rpc = requests.find((r) => r.url.includes("/rpc/record_activity"))!;
  assert.deepEqual(JSON.parse(rpc.body), { p_user: "user-1", p_day: dayInTimeZone(new Date(), "Pacific/Kiritimati"), p_kind: "tutor" });
});

test("a day the caller has worked out is sent as it is, and the timezone isn't read again", async () => {
  const recordActivity = await load();
  const before = requests.length;
  recordActivity("user-1", "view", "2026-12-04");
  await waitFor(() => requests.length > before);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(requests.length, before + 1, "one request: the count");
  assert.ok(requests[before].url.includes("/rpc/record_activity"));
  assert.deepEqual(JSON.parse(requests[before].body), { p_user: "user-1", p_day: "2026-12-04", p_kind: "view" });
});

test("recordActivity swallows a failure and logs only the kind and an error code", async () => {
  const recordActivity = await load();
  fail = true;
  assert.doesNotThrow(() => recordActivity("user-1", "save"));
  await waitFor(() => warnings.length === 1);
  assert.equal(warnings[0], "[activity] not recorded: save XX000");
  fail = false;
});

test("recordActivity does nothing without the server key", async () => {
  const recordActivity = await load();
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  const before = requests.length;
  assert.doesNotThrow(() => recordActivity("user-1", "view"));
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(requests.length, before);
});
