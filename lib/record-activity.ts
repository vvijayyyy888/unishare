// Server side of the activity heatmap: count one thing a signed-in user did. It never
// throws and never makes the caller wait, so what it counts can't be slowed or broken by it.
import "server-only";
import { after } from "next/server";
import { type ActivityKind, dayInTimeZone } from "@/lib/activity";
import { createAdminClient } from "@/lib/supabase/admin";

/** The user's saved timezone, or UTC. */
export async function timeZoneOf(admin: NonNullable<ReturnType<typeof createAdminClient>>, userId: string): Promise<string> {
  const { data } = await admin.from("user_settings").select("timezone").eq("user_id", userId).maybeSingle();
  return data?.timezone ?? "UTC";
}

/** `day` is for a caller that has already worked it out from the saved timezone, which then isn't read again. */
export function recordActivity(userId: string, kind: ActivityKind, day?: string): void {
  const at = new Date();
  const task = async () => {
    try {
      const admin = createAdminClient();
      if (!admin) return;
      const on = day ?? dayInTimeZone(at, await timeZoneOf(admin, userId));
      const { error } = await admin.rpc("record_activity", { p_user: userId, p_day: on, p_kind: kind });
      if (error) throw error;
    } catch (error) {
      // The kind and an error code only: nothing about the person.
      const { code, name } = (error ?? {}) as { code?: string; name?: string };
      console.warn("[activity] not recorded:", kind, code || name || "unknown");
    }
  };
  try {
    after(task);
  } catch {
    // Not inside a request (a script or a test): run it anyway, without waiting.
    void task();
  }
}
