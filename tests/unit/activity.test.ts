// The activity heatmap's rules (lib/activity.ts): levels, days in a timezone, streaks, the week
// grid, the once-a-day view cookie, and what the backfill would add.
import assert from "node:assert/strict";
import test from "node:test";
import { activityStats, addDays, dayInTimeZone, describeDay, gridLabel, isTimeZone, levelOf, monthLabels, noteView, viewCounted, weekLayout, type ActivityDay } from "@/lib/activity";
import { planActivityBackfill, type PastEvent } from "@/lib/activity-backfill";

const on = (...days: string[]): ActivityDay[] => days.map((day) => ({ day, total: 1 }));
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

test("levels: none, then 1–2, 3–5, 6–9 and 10 or more", () => {
  assert.deepEqual(
    [-1, 0, 1, 2, 3, 5, 6, 9, 10, 250].map(levelOf),
    [0, 0, 1, 1, 2, 2, 3, 3, 4, 4],
  );
});

test("the tooltip's words", () => {
  assert.equal(describeDay("2026-12-04", 3), "3 activities on Dec 4");
  assert.equal(describeDay("2026-01-31", 1), "1 activity on Jan 31");
  assert.equal(describeDay("2026-12-04", 0), "No activity on Dec 4");
});

test("a day is the date where the user is: midnight there starts the next one", () => {
  const instant = new Date("2026-12-04T15:00:00Z");
  assert.equal(dayInTimeZone(instant, "Asia/Seoul"), "2026-12-05");
  assert.equal(dayInTimeZone(instant, "America/Los_Angeles"), "2026-12-04");
  assert.equal(dayInTimeZone(new Date("2026-12-04T23:59:59.999Z"), "UTC"), "2026-12-04");
  assert.equal(dayInTimeZone(new Date("2026-12-05T00:00:00.000Z"), "UTC"), "2026-12-05");
  // Half-hour offset.
  assert.equal(dayInTimeZone(new Date("2026-12-04T18:29:59Z"), "Asia/Kolkata"), "2026-12-04");
  assert.equal(dayInTimeZone(new Date("2026-12-04T18:30:00Z"), "Asia/Kolkata"), "2026-12-05");
  // Daylight saving: New York is 5 hours behind in winter, 4 in summer.
  assert.equal(dayInTimeZone(new Date("2026-03-08T04:59:00Z"), "America/New_York"), "2026-03-07");
  assert.equal(dayInTimeZone(new Date("2026-07-01T04:00:00Z"), "America/New_York"), "2026-07-01");
  assert.equal(dayInTimeZone(instant, "Mars/Olympus"), "2026-12-04", "an unknown zone counts as UTC");
});

test("only real IANA timezone names are accepted", () => {
  for (const zone of ["Asia/Seoul", "UTC", "America/Argentina/Buenos_Aires", "Etc/GMT+9"]) assert.ok(isTimeZone(zone), zone);
  for (const zone of ["", "+09:00", "Mars/Olympus", "Asia/Seoul; drop table x", "x".repeat(65), null, 9]) assert.ok(!isTimeZone(zone), String(zone));
});

test("adding days crosses months, years and leap days", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
});

test("streaks: consecutive days; a gap day ends one", () => {
  const stats = activityStats(on("2026-12-11", "2026-12-10", "2026-12-08", "2026-12-07", "2026-12-06", "2026-12-05"), "2026-12-11");
  assert.equal(stats.current, 2);
  assert.equal(stats.longest, 4);
});

test("streaks: today with nothing yet doesn't break the current streak, a whole missed day does", () => {
  const days = on("2026-12-10", "2026-12-09", "2026-12-08");
  assert.equal(activityStats(days, "2026-12-11").current, 3);
  assert.equal(activityStats(days, "2026-12-12").current, 0);
  assert.equal(activityStats(days, "2026-12-12").longest, 3);
});

test("streaks follow the user's timezone day boundaries", () => {
  const instants = ["2026-12-01T14:00:00Z", "2026-12-02T16:00:00Z"].map((i) => new Date(i));
  const daysIn = (zone: string) => on(...instants.map((i) => dayInTimeZone(i, zone)));
  assert.equal(activityStats(daysIn("UTC"), "2026-12-02").current, 2, "in UTC these are two days in a row");
  assert.equal(activityStats(daysIn("Asia/Seoul"), "2026-12-03").current, 1, "in Seoul it is Dec 1 and Dec 3: a gap day between");
});

test("counts: nothing yet; this calendar year; the 52 weeks shown; no future days", () => {
  assert.deepEqual(activityStats([], "2026-12-11"), { thisYear: 0, inGrid: 0, current: 0, longest: 0 });
  const stats = activityStats(on("2027-01-02", "2027-01-01", "2026-12-31", "2026-06-01", "2025-01-01", "2027-01-09"), "2027-01-02");
  assert.equal(stats.thisYear, 2);
  assert.equal(stats.inGrid, 4, "the day long ago is outside the grid and the later one hasn't happened");
  assert.equal(stats.current, 3, "a streak runs over New Year");
  assert.equal(activityStats([{ day: "2026-12-11", total: 0 }], "2026-12-11").inGrid, 0);
});

test("week layout: 52 weeks, Sunday to Saturday, ending today, with the rest of this week empty", () => {
  const columns = weekLayout("2026-12-11"); // a Friday
  assert.equal(columns.length, 52);
  assert.ok(columns.every((week) => week.length === 7));
  assert.ok(columns.every((week) => weekday(week[0]!) === 0), "every column starts on a Sunday");
  assert.equal(columns[0][0], "2025-12-14");
  assert.deepEqual(columns[51], ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", null]);
  const days = columns.flat().filter((d): d is string => d !== null);
  assert.ok(days.every((day, i) => i === 0 || day === addDays(days[i - 1], 1)), "no day is missing or repeated");

  assert.deepEqual(weekLayout("2026-12-06")[51], ["2026-12-06", null, null, null, null, null, null], "a Sunday starts a week");
  assert.ok(weekLayout("2026-12-12")[51].every((d) => d !== null), "a Saturday ends one");
  assert.equal(weekLayout("2026-12-11", 26).length, 26);
  assert.deepEqual(weekLayout("2026-12-11", 26)[0], columns[26], "the small grid is the last 26 weeks");
});

test("month names sit above the first week of each month, without two on top of each other", () => {
  const labels = monthLabels(weekLayout("2026-12-11"));
  assert.deepEqual(labels.slice(0, 2), [{ column: 0, label: "Dec" }, { column: 3, label: "Jan" }]);
  assert.deepEqual(labels.at(-1), { column: 51, label: "Dec" });
  // The grid starts in the last week of December: only January is named there.
  assert.deepEqual(monthLabels(weekLayout("2026-12-20"))[0], { column: 1, label: "Jan" });
});

test("the screen reader's label names the weeks the grid shows and counts the active days in those", () => {
  // From Friday 2026-12-11, 52 weeks start on 2025-12-14 and 26 on 2026-06-14.
  const days = on("2026-12-11", "2026-12-10", "2026-06-14", "2026-06-13", "2025-12-14", "2025-12-13");
  assert.equal(gridLabel(days, "2026-12-11", 52, 2), "5 active days in the last 52 weeks, current streak 2 days");
  assert.equal(gridLabel(days, "2026-12-11", 26, 2), "3 active days in the last 26 weeks, current streak 2 days");
  assert.equal(gridLabel(on("2026-12-11"), "2026-12-11", 26, 1), "1 active day in the last 26 weeks, current streak 1 day");
  assert.equal(gridLabel([], "2026-12-11", 52, 0), "0 active days in the last 52 weeks, current streak 0 days");
});

test("an opened material counts once a day, however often it is opened", () => {
  const first = noteView(undefined, "2026-12-11", "Asia/Seoul", "aaa");
  assert.equal(first, "2026-12-11:Asia/Seoul:aaa");
  assert.equal(noteView(first!, "2026-12-11", "Asia/Seoul", "aaa"), null);
  const second = noteView(first!, "2026-12-11", "Asia/Seoul", "bbb");
  assert.equal(second, "2026-12-11:Asia/Seoul:aaa.bbb");
  assert.equal(noteView(second!, "2026-12-12", "Asia/Seoul", "aaa"), "2026-12-12:Asia/Seoul:aaa", "a new day starts again");
  assert.equal(noteView("nonsense", "2026-12-11", "UTC", "aaa"), "2026-12-11:UTC:aaa");
  let cookie = "";
  for (let i = 0; i < 300; i++) cookie = noteView(cookie, "2026-12-11", "America/Argentina/Buenos_Aires", `hash-${String(i).padStart(6, "0")}`) ?? cookie;
  assert.equal(cookie.split(":")[2].split(".").length, 200);
  assert.ok(encodeURIComponent(cookie).length < 4000, "it still fits in a cookie");
});

test("the cookie alone says a view was counted, until midnight in the zone it was counted in", () => {
  const cookie = noteView(undefined, "2026-12-11", "Asia/Seoul", "aaa")!;
  assert.ok(viewCounted(cookie, "aaa", new Date("2026-12-11T14:59:59Z")), "23:59 in Seoul");
  assert.ok(!viewCounted(cookie, "aaa", new Date("2026-12-11T15:00:00Z")), "midnight there: a new day");
  const morning = new Date("2026-12-11T01:00:00Z");
  assert.ok(!viewCounted(cookie, "bbb", morning), "another material");
  assert.ok(!viewCounted(undefined, "aaa", morning));
  assert.ok(!viewCounted("2026-12-11:aaa", "aaa", morning), "the earlier value without a zone isn't trusted");
  assert.ok(!viewCounted("nonsense", "aaa", morning));
});

test("backfill: the timestamps' counts per day in each user's timezone, less what is recorded already", () => {
  const events: PastEvent[] = [
    { userId: "ann", kind: "upload", at: "2026-12-01T20:00:00Z" },
    { userId: "ann", kind: "upload", at: "2026-12-01T21:00:00Z" },
    { userId: "ann", kind: "tutor", at: "2026-12-01T22:00:00Z" },
    { userId: "ben", kind: "save", at: "2026-12-01T20:00:00Z" },
    { userId: "ben", kind: "save", at: "2024-01-01T00:00:00Z" },
  ];
  const zones = new Map([["ann", "Asia/Seoul"]]);
  const now = new Date("2026-12-11T00:00:00Z");
  const plan = planActivityBackfill(events, zones, [], now);
  assert.deepEqual(plan, [
    { userId: "ben", day: "2026-12-01", kind: "save", times: 1 },
    { userId: "ann", day: "2026-12-02", kind: "tutor", times: 1 },
    { userId: "ann", day: "2026-12-02", kind: "upload", times: 2 },
  ]);
  const half = planActivityBackfill(events, zones, [{ user_id: "ann", day: "2026-12-02", breakdown: { upload: 1, view: 4 } }], now);
  assert.equal(half.find((a) => a.kind === "upload")!.times, 1, "only the missing one");
  const done = [
    { user_id: "ann", day: "2026-12-02", breakdown: { upload: 2, tutor: 1 } },
    { user_id: "ben", day: "2026-12-01", breakdown: { save: 1 } },
  ];
  assert.deepEqual(planActivityBackfill(events, zones, done, now), [], "running it again adds nothing");
  // First run before Ann's browser had saved a timezone (so in UTC, Dec 1), second one after.
  const inUtc = [
    { user_id: "ann", day: "2026-12-01", breakdown: { upload: 2, tutor: 1 } },
    { user_id: "ben", day: "2026-12-01", breakdown: { save: 1 } },
  ];
  assert.deepEqual(planActivityBackfill(events, zones, inUtc, now), [], "a timezone saved in between doesn't count anything twice");
});
