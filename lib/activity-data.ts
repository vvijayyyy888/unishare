// What Home's activity card shows, read with the visitor's own session (row level security: their
// rows only).
import { addDays, dayInTimeZone, type ActivityDay } from "@/lib/activity";
import type { createClient } from "@/lib/supabase/server";

export type Activity = { days: ActivityDay[]; timeZone: string };

/**
 * The last year's days with something on them (at most 366 rows) and the saved timezone. Null while
 * add_activity_heatmap.sql hasn't been run: Home then has no card.
 */
export async function getActivity(supabase: Awaited<ReturnType<typeof createClient>>, userId: string): Promise<Activity | null> {
  const since = addDays(dayInTimeZone(new Date(), "UTC"), -366);
  const [rows, settings] = await Promise.all([
    supabase.from("user_activity_days").select("day, total").eq("user_id", userId).gte("day", since).order("day", { ascending: false }).limit(366),
    supabase.from("user_settings").select("timezone").eq("user_id", userId).maybeSingle(),
  ]);
  if (rows.error?.code === "PGRST205" || rows.error?.code === "42P01") return null;
  if (rows.error) throw rows.error;
  return { days: rows.data, timeZone: settings.data?.timezone ?? "UTC" };
}
