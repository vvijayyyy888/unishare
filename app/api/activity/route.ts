import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { json, readJson, sessionUser } from "@/lib/account-server";
import { dayInTimeZone, noteView } from "@/lib/activity";
import { recordActivity, timeZoneOf } from "@/lib/record-activity";
import { createAdminClient } from "@/lib/supabase/admin";

const bodySchema = z.object({ kind: z.enum(["view", "upload", "save"]), materialId: z.uuid() });

/** An upload or a save is only counted if it was made this recently. */
const JUST_NOW_MS = 10 * 60_000;
/** Remembers today's counted views on this browser (lib/activity.ts noteView). */
const VIEWS_COOKIE = "activity-views";

const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });

/**
 * The browser's part of the activity heatmap: opening a material, finishing an upload and saving to
 * the Library happen in the browser, so it says so here. It is checked with the person's own session
 * before anything is counted, always for the signed-in user:
 *   view    a material they can see; once per material per day (kept in a cookie, as the database
 *           stores no material ids)
 *   upload  a material of theirs made in the last few minutes
 *   save    an item added to their Library in the last few minutes
 * 204 whether or not it counted.
 */
export async function POST(request: Request) {
  const { supabase, user } = await sessionUser();
  if (!user) return json({ error: "Please log in." }, 401);
  const parsed = bodySchema.safeParse(await readJson(request, 200));
  if (!parsed.success) return json({ error: "That request isn't valid." }, 400);
  const { kind, materialId } = parsed.data;

  const since = new Date(Date.now() - JUST_NOW_MS).toISOString();
  const { data } =
    kind === "view"
      ? await supabase.from("materials").select("id").eq("id", materialId).maybeSingle()
      : kind === "upload"
        ? await supabase.from("materials").select("id").eq("id", materialId).eq("uploader_id", user.id).gte("created_at", since).maybeSingle()
        : await supabase.from("library_items").select("id").eq("material_id", materialId).eq("owner_id", user.id).gte("created_at", since).maybeSingle();
  if (!data) return done();

  if (kind === "view") {
    const admin = createAdminClient();
    if (!admin) return done();
    const jar = await cookies();
    const day = dayInTimeZone(new Date(), await timeZoneOf(admin, user.id));
    const hash = createHash("sha256").update(`${user.id}:${materialId}`).digest("base64url").slice(0, 11);
    const seen = noteView(jar.get(VIEWS_COOKIE)?.value, day, hash);
    if (!seen) return done();
    jar.set(VIEWS_COOKIE, seen, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/api/activity",
      maxAge: 2 * 86_400,
    });
  }

  recordActivity(user.id, kind);
  return done();
}
