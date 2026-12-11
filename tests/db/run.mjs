// npm test (database part): every test file builds its own in-memory database from
// supabase/schema.sql and the migrations, then checks the rules in it. No secrets.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../support/env.mjs";
import { createDatabase, MIGRATIONS } from "./harness.mjs";

const TESTS = ["courses.test.mjs", "browse.test.mjs", "mind-maps.test.mjs", "text-keys.test.mjs", "ai-limits.test.mjs", "plan-interest.test.mjs", "settings-feedback.test.mjs", "tutor-messages.test.mjs", "retrieval.test.mjs", "browse-semantic.test.mjs", "activity.test.mjs"];

let failed = 0;
let total = 0;

// A new migration must be added to the build order in harness.mjs.
const listed = new Set(MIGRATIONS.map((f) => f.replace("migrations/", "")));
const unlisted = readdirSync(join(ROOT, "supabase", "migrations")).filter((f) => f.endsWith(".sql") && !listed.has(f));
if (unlisted.length) {
  failed++;
  console.log(`✗ Migrations missing from MIGRATIONS in tests/db/harness.mjs: ${unlisted.join(", ")}`);
} else {
  console.log(`✓ All ${listed.size - 1} migrations are in the build order`);
}

for (const file of TESTS) {
  const test = await import(`./${file}`);
  const results = [];
  const check = (name, ok, detail = "") => results.push({ test: name, result: ok ? "PASS" : "FAIL", detail: String(detail ?? "").slice(0, 100) });
  const started = Date.now();
  try {
    await test.run({ ...(await createDatabase()), check });
  } catch (err) {
    results.push({ test: "script", result: "ERROR", detail: String(err?.message ?? err).slice(0, 300) });
  }
  const bad = results.filter((r) => r.result !== "PASS");
  total += results.length;
  failed += bad.length;
  console.log(`${bad.length ? "✗" : "✓"} ${test.title}: ${results.length - bad.length}/${results.length} checks (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  if (bad.length) console.table(bad);
}

console.log(failed ? `\nDatabase tests: ${failed} failed of ${total}` : `\nDatabase tests: all ${total} checks passed`);
process.exit(failed ? 1 : 0);
