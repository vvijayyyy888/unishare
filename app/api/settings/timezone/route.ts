import { z } from "zod";
import { json, readJson, sessionUser } from "@/lib/account-server";
import { isTimeZone } from "@/lib/activity";

const bodySchema = z.strictObject({ timeZone: z.string().max(64) });

/** Saves the browser's timezone to the signed-in user's own settings, so the activity heatmap's days are theirs. */
export async function PUT(request: Request) {
  const { supabase, user } = await sessionUser();
  if (!user) return json({ error: "Please log in." }, 401);
  const parsed = bodySchema.safeParse(await readJson(request, 200));
  if (!parsed.success || !isTimeZone(parsed.data.timeZone)) return json({ error: "That isn't a timezone." }, 400);
  const { error } = await supabase.from("user_settings").upsert({ user_id: user.id, timezone: parsed.data.timeZone }, { onConflict: "user_id" });
  if (error) {
    // Most likely add_activity_heatmap.sql hasn't been run yet.
    console.error("[settings] couldn't save the timezone:", error.code);
    return json({ error: "Your timezone couldn't be saved." }, 500);
  }
  return json({ timeZone: parsed.data.timeZone });
}
