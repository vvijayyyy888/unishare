// What scripts/backfill-activity.ts would add to the activity heatmap from the timestamps already
// stored: uploads, Library saves and questions to the tutor. Nothing else leaves a timestamp, so
// opened materials and generated study tools from before can't be recovered.
import { type ActivityKind, addDays, dayInTimeZone } from "@/lib/activity";

export type PastKind = Extract<ActivityKind, "upload" | "save" | "tutor">;
export type PastEvent = { userId: string; kind: PastKind; at: string };
export type RecordedDay = { user_id: string; day: string; breakdown: Partial<Record<ActivityKind, number>> };
export type Addition = { userId: string; day: string; kind: PastKind; times: number };

/**
 * For each user, day and kind: how many more the timestamps show than are already recorded. So a
 * second run adds nothing, an interrupted one carries on, and what the app has recorded itself isn't
 * counted twice. Days are in each user's saved timezone (UTC without one); only the last year counts.
 *
 * A timezone saved or changed since an earlier run moves an event to the day before or after. So a
 * count recorded on a neighbouring day that no timestamp there explains covers it: better to miss
 * one than to count it twice.
 */
export function planActivityBackfill(events: PastEvent[], timeZones: Map<string, string>, recorded: RecordedDay[], now: Date): Addition[] {
  const since = addDays(dayInTimeZone(now, "UTC"), -366);
  const keyOf = (userId: string, day: string, kind: string) => `${userId} ${day} ${kind}`;
  const found = new Map<string, Addition>();
  for (const { userId, kind, at } of events) {
    const day = dayInTimeZone(new Date(at), timeZones.get(userId) ?? "UTC");
    if (day < since) continue;
    const key = keyOf(userId, day, kind);
    const entry = found.get(key) ?? { userId, day, kind, times: 0 };
    entry.times++;
    found.set(key, entry);
  }

  const have = new Map<string, number>();
  const spare = new Map<string, number>();
  for (const r of recorded) {
    for (const [kind, count] of Object.entries(r.breakdown)) {
      const key = keyOf(r.user_id, r.day, kind);
      have.set(key, count);
      spare.set(key, Math.max(0, count - (found.get(key)?.times ?? 0)));
    }
  }

  const plan: Addition[] = [];
  for (const a of [...found.values()].sort((a, b) => a.day.localeCompare(b.day) || a.userId.localeCompare(b.userId) || a.kind.localeCompare(b.kind))) {
    let times = a.times - (have.get(keyOf(a.userId, a.day, a.kind)) ?? 0);
    for (const near of [addDays(a.day, -1), addDays(a.day, 1)]) {
      const key = keyOf(a.userId, near, a.kind);
      const covered = Math.min(Math.max(times, 0), spare.get(key) ?? 0);
      if (!covered) continue;
      times -= covered;
      spare.set(key, spare.get(key)! - covered);
    }
    if (times > 0) plan.push({ ...a, times });
  }
  return plan;
}
