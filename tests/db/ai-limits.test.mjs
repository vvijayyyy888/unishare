// supabase/tests/ai_limits_test.sql, run automatically: users can't change the AI
// daily limit, refund or delete their calls, or claim more than the limit.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../support/env.mjs";

export const title = "AI daily limit (fix_ai_limits.sql, supabase/tests/ai_limits_test.sql)";

export async function run({ db, migrate, check }) {
  await migrate();
  // The SQL test acts as the oldest account.
  await db.query("insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'ai@example.com', '{}')");

  /** The report lines: the script always ends by raising an error that carries them (rolling back its claims). */
  async function report() {
    let message = "";
    try {
      await db.exec(readFileSync(join(ROOT, "supabase/tests/ai_limits_test.sql"), "utf8"));
    } catch (err) {
      message = err.message;
    }
    await db.exec("rollback").catch(() => {});
    check("the SQL test produced its report", message.includes("TEST REPORT"), message.slice(0, 90));
    return message.split("\n").filter((l) => /^\([a-z]\) (PASS|FAIL)/.test(l.trim()));
  }

  const lines = await report();
  check("…with all its checks", lines.length >= 6, lines.length);
  for (const line of lines) check(line.trim().replace(/^\(([a-z])\) (PASS|FAIL): /, "($1) "), line.includes("PASS"), line.trim().slice(0, 90));

  // The same script with another limit (the live project uses 50, not the seeded 20).
  await db.query("update public.app_settings set value = 50 where key = 'ai_daily_limit'");
  const c = (await report()).find((l) => l.trim().startsWith("(c)")) ?? "";
  check("with a daily limit of 50, (c) still passes", c.includes("PASS") && c.includes("daily limit 50") && c.includes("allowed 50"), c.trim().slice(0, 90));
}
