// Fill in the activity heatmap from before it existed, from stored timestamps only: uploads, Library
// saves and questions to the tutor. Review only unless asked to run:
//
//   npm run backfill:activity             counts what would be added and shows a sample; changes nothing
//   npm run backfill:activity -- --run    adds it, one record_activity() call at a time
//
// Needs SUPABASE_SERVICE_ROLE_KEY in .env.local and add_activity_heatmap.sql. Safe to run again.
// Days use each person's saved timezone (UTC until they have opened Home), so it is most exact later on.

import { type Addition, type PastEvent, planActivityBackfill, type RecordedDay } from "@/lib/activity-backfill";
import { createAdminClient } from "@/lib/supabase/admin";

type Result<T> = PromiseLike<{ data: T[] | null; error: { message: string; code?: string } | null }>;

const PAGE = 1000;

/** Every row, a page at a time. */
async function all<T>(page: (from: number, to: number) => Result<T>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) return rows;
  }
}

async function main() {
  const run = process.argv.includes("--run");
  const admin = createAdminClient();
  if (!admin) throw new Error("Set SUPABASE_SERVICE_ROLE_KEY in .env.local first.");

  // A day more than a year, so every timezone's first day is included.
  const since = new Date(Date.now() - 368 * 86_400_000).toISOString();
  const uploads = await all((a, b) => admin.from("materials").select("uploader_id, created_at").gte("created_at", since).order("created_at").order("id").range(a, b));
  const saves = await all((a, b) => admin.from("library_items").select("owner_id, created_at").gte("created_at", since).order("created_at").order("id").range(a, b));
  const questions = await all((a, b) => admin.from("tutor_messages").select("user_id, created_at").eq("role", "user").gte("created_at", since).order("id").range(a, b));
  const events: PastEvent[] = [
    // Materials whose uploader deleted their account have none.
    ...uploads.flatMap((r) => (r.uploader_id ? [{ userId: r.uploader_id, kind: "upload" as const, at: r.created_at }] : [])),
    ...saves.map((r) => ({ userId: r.owner_id, kind: "save" as const, at: r.created_at })),
    ...questions.map((r) => ({ userId: r.user_id, kind: "tutor" as const, at: r.created_at })),
  ];

  const zones = await all((a, b) => admin.from("user_settings").select("user_id, timezone").order("user_id").range(a, b)).catch(() => null);
  const recorded = await all<RecordedDay>((a, b) => admin.from("user_activity_days").select("user_id, day, breakdown").order("user_id").order("day").range(a, b)).catch(
    () => null,
  );
  const missing = !zones || !recorded;

  const plan: Addition[] = planActivityBackfill(events, new Map((zones ?? []).map((z) => [z.user_id, z.timezone])), recorded ?? [], new Date());
  const added = (kind: Addition["kind"]) => plan.filter((a) => a.kind === kind).reduce((sum, a) => sum + a.times, 0);

  console.log(`Found since ${since.slice(0, 10)}: ${uploads.length} uploads, ${saves.length} Library saves, ${questions.length} tutor questions.`);
  console.log(`Would add: ${added("upload")} uploads, ${added("save")} saves, ${added("tutor")} tutor questions.`);
  console.log(`That is ${new Set(plan.map((a) => `${a.userId} ${a.day}`)).size} days for ${new Set(plan.map((a) => a.userId)).size} users.`);
  if (plan.length) console.log("Sample:");
  for (const a of plan.slice(-10)) console.log(`  user ${a.userId.slice(0, 8)}…  ${a.day}  ${a.kind} × ${a.times}`);
  if (missing) console.log("add_activity_heatmap.sql hasn't been run yet: run it before --run.");
  if (!run) {
    console.log("Review only: nothing was changed. Add --run to add it (npm run backfill:activity -- --run).");
    return;
  }
  if (missing) return;

  let done = 0;
  for (const a of plan) {
    for (let i = 0; i < a.times; i++) {
      const { error } = await admin.rpc("record_activity", { p_user: a.userId, p_day: a.day, p_kind: a.kind });
      if (error) throw new Error(`Stopped after ${done}: ${error.message}. Run it again to carry on.`);
      done++;
    }
  }
  console.log(`Added ${done}.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
