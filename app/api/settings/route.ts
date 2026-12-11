import { json, readJson, sessionUser } from "@/lib/account-server";
import { cleanAppearance } from "@/lib/settings";
import { parseSettings, SETTINGS_BODY_LIMIT } from "@/lib/settings-schema";

/**
 * The signed-in user's saved appearance (theme, text size, font): { settings }, or null when nothing
 * is saved yet. Read with their own session (row level security: their row only).
 */
export async function GET() {
  const { supabase, user } = await sessionUser();
  if (!user) return json({ error: "Please log in." }, 401);
  const { data, error } = await supabase.from("user_settings").select("settings").eq("user_id", user.id).maybeSingle();
  if (error) {
    // Most likely add_settings_feedback.sql hasn't been run yet.
    console.error("[settings] couldn't read:", error.code);
    return json({ error: "Your settings couldn't be loaded." }, 500);
  }
  const saved = data ? cleanAppearance(data.settings) : null;
  // A row kept only for the timezone holds no appearance: nothing is saved yet.
  return json({ settings: saved && Object.keys(saved).length ? saved : null });
}

/** Saves the signed-in user's appearance. Only theme, text size and font, with allowed values; anything else is refused. */
export async function PUT(request: Request) {
  const { supabase, user } = await sessionUser();
  if (!user) return json({ error: "Please log in." }, 401);
  const parsed = parseSettings(await readJson(request, SETTINGS_BODY_LIMIT));
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  const { error } = await supabase.from("user_settings").upsert({ user_id: user.id, settings: parsed.settings }, { onConflict: "user_id" });
  if (error) {
    console.error("[settings] couldn't save:", error.code);
    return json({ error: "Your settings couldn't be saved." }, 500);
  }
  return json({ settings: parsed.settings });
}
