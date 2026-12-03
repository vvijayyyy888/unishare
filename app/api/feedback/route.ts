import { json, readJson, sessionUser } from "@/lib/account-server";
import { checkFeedback, FEEDBACK_DAILY_LIMIT } from "@/lib/feedback";

/**
 * Sends feedback from Settings → Feedback. Signed-in users only; checked here (category, 10 to 2,000
 * characters) and again by the database, which also allows at most 5 messages per person in 24 hours.
 * Written with the person's own session: they can add rows but never read them. The message itself
 * is never logged.
 */
export async function POST(request: Request) {
  const { supabase, user } = await sessionUser();
  if (!user) return json({ error: "Please log in to send feedback." }, 401);
  const checked = checkFeedback(await readJson(request, 20_000));
  if (!checked.ok) return json({ error: "Please check the form.", problems: checked.problems }, 400);
  const { category, message, contactOk } = checked.feedback;
  const { error } = await supabase.from("feedback").insert({ category, message, contact_ok: contactOk });
  if (error) {
    if (error.code === "P0001" && /feedback_rate_limit/.test(error.message)) {
      return json({ error: `You've sent ${FEEDBACK_DAILY_LIMIT} messages in the last 24 hours. Please try again tomorrow.` }, 429);
    }
    console.error("[feedback] couldn't save:", error.code);
    return json({ error: "Your message couldn't be sent. Please try again." }, 500);
  }
  return json({ ok: true }, 201);
}
