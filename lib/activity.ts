// The activity heatmap's rules, for the server and the browser alike: the kinds, which
// day something happened on, levels, streaks and the week grid. Days are plain
// "YYYY-MM-DD" strings: the user's own calendar date.

export const ACTIVITY_KINDS = ["view", "generate", "tutor", "upload", "save"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

/** One day with something on it; days without have no entry. */
export type ActivityDay = { day: string; total: number };

export const WEEKS = 52;
/** What the card shows unless a whole year is chosen. */
export const HALF_WEEKS = 26;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The same shape the database accepts (add_activity_heatmap.sql). */
const ZONE_NAME = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/;

/** A real IANA timezone name, such as "Asia/Seoul" or "UTC". */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 64 || !ZONE_NAME.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** The calendar date of an instant where the user is. A zone this machine doesn't know counts as UTC. */
export function dayInTimeZone(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: isTimeZone(timeZone) ? timeZone : "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  const part = (type: "year" | "month" | "day") => parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

const midnight = (day: string) => new Date(`${day}T00:00:00Z`);

export function addDays(day: string, days: number): string {
  return new Date(midnight(day).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

/** "Dec 4". */
export function formatDay(day: string): string {
  return `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;
}

/** "3 activities on Dec 4", or "No activity on Dec 4". */
export function describeDay(day: string, total: number): string {
  if (total <= 0) return `No activity on ${formatDay(day)}`;
  return `${total} ${total === 1 ? "activity" : "activities"} on ${formatDay(day)}`;
}

/** 0 for none, then 1–2, 3–5, 6–9 and 10 or more. */
export function levelOf(total: number): 0 | 1 | 2 | 3 | 4 {
  if (total <= 0) return 0;
  if (total <= 2) return 1;
  if (total <= 5) return 2;
  return total <= 9 ? 3 : 4;
}

/** The heatmap's columns, oldest first: weeks from Sunday to Saturday, the last one holding today.
 * Days that haven't happened yet are null. */
export function weekLayout(today: string, weeks = WEEKS): (string | null)[][] {
  const first = addDays(today, -(midnight(today).getUTCDay() + (weeks - 1) * 7));
  return Array.from({ length: weeks }, (_, column) =>
    Array.from({ length: 7 }, (_, row) => {
      const day = addDays(first, column * 7 + row);
      return day <= today ? day : null;
    }),
  );
}

/** A month's name above the first column that starts in it. */
export function monthLabels(columns: (string | null)[][]): { column: number; label: string }[] {
  const labels: { column: number; label: string }[] = [];
  let previous = "";
  columns.forEach((week, column) => {
    const month = week[0]!.slice(5, 7);
    if (month !== previous) labels.push({ column, label: MONTHS[Number(month) - 1] });
    previous = month;
  });
  // The first month may have only a week or two left: not enough room for both names.
  if (labels.length > 1 && labels[1].column - labels[0].column < 3) labels.shift();
  return labels;
}

/** The numbers beside the grid. A streak is consecutive days with at least one activity;
 * today doesn't break the current one until it is over. */
export function activityStats(days: ActivityDay[], today: string) {
  const active = new Set(days.filter((d) => d.total > 0 && d.day <= today).map((d) => d.day));

  let current = 0;
  for (let day = active.has(today) ? today : addDays(today, -1); active.has(day); day = addDays(day, -1)) current++;

  let longest = 0;
  for (const day of active) {
    if (active.has(addDays(day, -1))) continue; // not the start of a run
    let length = 1;
    while (active.has(addDays(day, length))) length++;
    longest = Math.max(longest, length);
  }

  const gridStart = weekLayout(today)[0][0]!;
  return {
    thisYear: [...active].filter((day) => day.slice(0, 4) === today.slice(0, 4)).length,
    inGrid: [...active].filter((day) => day >= gridStart).length,
    current,
    longest,
  };
}

/** What a screen reader hears for the grid: the weeks it shows, and the active days in those. */
export function gridLabel(days: ActivityDay[], today: string, weeks: number, currentStreak: number): string {
  const from = weekLayout(today, weeks)[0][0]!;
  const active = days.filter((d) => d.total > 0 && d.day >= from && d.day <= today).length;
  const unit = (n: number) => (n === 1 ? "day" : "days");
  return `${active} active ${unit(active)} in the last ${weeks} weeks, current streak ${currentStreak} ${unit(currentStreak)}`;
}

/** Enough for a day of reading; the cookie stays under its size limit. */
const VIEWS_REMEMBERED = 200;

// "Once per material per day" is remembered in a cookie, as the database keeps no material ids.
// The value is "day:zone:hash.hash". The zone the day was worked out in is kept with it, so a
// repeat view is told from a new day without asking the database for the timezone.
function readViews(cookie: string | undefined) {
  const [day = "", zone = "", list = ""] = (cookie ?? "").split(":");
  return { day, zone, seen: list.split(".").filter(Boolean) };
}

/** Whether this browser has counted this one already, on what is still the same day. */
export function viewCounted(cookie: string | undefined, hash: string, at: Date): boolean {
  const { day, zone, seen } = readViews(cookie);
  return seen.includes(hash) && day === dayInTimeZone(at, zone);
}

/** The cookie's new value after counting one, or null if it was already counted that day. */
export function noteView(cookie: string | undefined, day: string, zone: string, hash: string): string | null {
  const kept = readViews(cookie);
  const seen = kept.day === day ? kept.seen : [];
  if (seen.includes(hash)) return null;
  return `${day}:${zone}:${[...seen, hash].slice(-VIEWS_REMEMBERED).join(".")}`;
}
