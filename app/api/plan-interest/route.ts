import { z } from "zod";
import { ipHash, json } from "@/lib/moderation-server";
import { PLANS } from "@/lib/plans";
import { createClient } from "@/lib/supabase/server";

/**
 * POST { plan: "pro" }: the signed-in user asks to hear about a plan (the "Get
 * early access" button). No payments. The plan is checked here, repeated clicks
 * are harmless (insert … on conflict do nothing), and it's rate limited.
 */

const bodySchema = z.object({ plan: z.enum(PLANS) });

// A few tries a minute per account and per IP address. Kept in this server's
// memory: enough to stop a loop of clicks, and each person has at most two rows.
const WINDOW_MS = 60_000;
const MAX_TRIES = 5;
const tries = new Map<string, number[]>();

function limited(...keys: string[]) {
  const now = Date.now();
  let over = false;
  for (const key of keys) {
    const recent = (tries.get(key) ?? []).filter((at) => now - at < WINDOW_MS);
    if (recent.length >= MAX_TRIES) over = true;
    else recent.push(now);
    tries.set(key, recent);
  }
  if (tries.size > 5000) for (const [key, list] of tries) if (!list.some((at) => now - at < WINDOW_MS)) tries.delete(key);
  return over;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return json({ error: "Log in to join the early-access list.", code: "signed_out" }, 401);

  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    // Not JSON: treated as an unknown plan below.
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return json({ error: "That plan doesn't exist.", code: "unknown_plan" }, 400);

  if (limited(`user:${user.id}`, `ip:${ipHash(request)}`)) {
    return json({ error: "That's a lot of tries. Please wait a minute and try again.", code: "rate_limited" }, 429);
  }

  const { error } = await supabase
    .from("plan_interest")
    .upsert({ user_id: user.id, plan: parsed.data.plan }, { onConflict: "user_id,plan", ignoreDuplicates: true });
  if (error) {
    const missing = error.code === "PGRST205" || error.code === "42P01" || /plan_interest/.test(error.message);
    console.error(`[plan-interest] couldn't save${missing ? " (run supabase/migrations/add_plan_interest.sql)" : ""}`, error);
    return json(
      {
        error: missing ? "The early-access list isn't open yet. Please try again later." : "We couldn't add you to the list. Please try again.",
        code: missing ? "unavailable" : "failed",
      },
      503,
    );
  }
  return json({ ok: true, plan: parsed.data.plan });
}
