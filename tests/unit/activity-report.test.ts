// What /api/activity does with the browser's word (lib/activity-report.ts): the order of its steps,
// that a view counted today asks the database nothing, and the per-user limit. The database and the
// cookie are fakes.
import assert from "node:assert/strict";
import test from "node:test";
import { handleReport, REPORT_LIMIT, type Report, type ReportDeps } from "@/lib/activity-report";
import type { Hits } from "@/lib/rate-limit";

function fake(at = "2026-12-11T10:00:00Z") {
  const state = {
    calls: [] as string[], // what the database was asked, in order
    cookie: undefined as string | undefined,
    now: new Date(at),
    may: true,
    zone: "Asia/Seoul" as string | null,
    hits: new Map() as Hits,
  };
  const deps = (): ReportDeps => ({
    cookie: state.cookie,
    setCookie: (value) => void (state.cookie = value),
    mayCount: async (report) => (state.calls.push(`check ${report.kind}`), state.may),
    timeZone: async () => (state.calls.push("timezone"), state.zone),
    record: (kind, day) => void state.calls.push(`record ${kind} ${day ?? "-"}`),
    now: () => state.now,
  });
  const send = (kind: Report["kind"], userId = "user-1", materialId = "material-1") => handleReport(userId, { kind, materialId }, deps(), state.hits);
  const taken = () => state.calls.splice(0);
  const wait = (ms: number) => void (state.now = new Date(state.now.getTime() + ms));
  return { state, send, taken, wait };
}

test("a first view is checked, dated in the user's timezone read once, and counted with that day", async () => {
  const { send, taken, state } = fake("2026-12-11T20:00:00Z"); // 05:00 on the 12th in Seoul
  assert.equal(await send("view"), 204);
  assert.deepEqual(taken(), ["check view", "timezone", "record view 2026-12-12"]);
  assert.match(state.cookie!, /^2026-12-12:Asia\/Seoul:[\w-]{11}$/);
});

test("a view already counted today returns before any database call", async () => {
  const { send, taken, state } = fake();
  await send("view");
  taken();
  assert.equal(await send("view"), 204);
  assert.deepEqual(taken(), [], "no check, no timezone, nothing recorded");
  await send("view", "user-1", "material-2");
  assert.equal(taken().length, 3, "another material is counted");
  await send("view", "user-2");
  assert.equal(taken().length, 3, "so is another person on the same browser");
  state.now = new Date("2026-12-11T15:00:00Z"); // midnight in Seoul
  await send("view");
  assert.deepEqual(taken(), ["check view", "timezone", "record view 2026-12-12"], "a new day counts again");
});

test("a view of something they can't see, or with no timezone to read, is neither remembered nor counted", async () => {
  const { send, taken, state } = fake();
  state.may = false;
  assert.equal(await send("view"), 204);
  assert.deepEqual(taken(), ["check view"]);
  state.may = true;
  state.zone = null;
  assert.equal(await send("view"), 204);
  assert.deepEqual(taken(), ["check view", "timezone"]);
  assert.equal(state.cookie, undefined);
});

test("uploads and saves are checked and recorded; the cookie isn't touched", async () => {
  const { send, taken, state } = fake();
  await send("upload");
  await send("save");
  assert.deepEqual(taken(), ["check upload", "record upload -", "check save", "record save -"]);
  state.may = false;
  await send("save");
  assert.deepEqual(taken(), ["check save"]);
  assert.equal(state.cookie, undefined);
});

test("a user may send 30 reports a minute and 300 an hour; over that it is 429 and nothing is asked", async () => {
  const { send, taken, state, wait } = fake();
  assert.deepEqual(REPORT_LIMIT, { perMinute: 30, perHour: 300 });
  for (let i = 0; i < REPORT_LIMIT.perMinute; i++) assert.equal(await send("save"), 204);
  taken();
  assert.equal(await send("save"), 429);
  assert.equal(await send("view"), 429);
  assert.deepEqual(taken(), []);
  assert.equal(await send("save", "user-2"), 204, "others are unaffected");
  wait(60_000);
  assert.equal(await send("save"), 204);

  for (let i = state.hits.get("user-1")!.length; i < REPORT_LIMIT.perHour; i++) {
    if (i % 25 === 0) wait(60_000);
    assert.equal(await send("save"), 204);
  }
  wait(60_000);
  assert.equal(await send("save"), 429, "the hour's limit");
});
