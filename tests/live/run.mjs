// npm run test:db: checks on your real Supabase project, through the same APIs
// the app uses (public key and signed-in sessions). Each check makes temporary
// @example.com accounts and data with the service role key and deletes them at
// the end. Needs NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY (in the environment or .env.local), and every
// migration applied. Run one file: npm run test:db -- courses
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "../support/env.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const TESTS = ["courses", "library", "privacy"];

loadEnv();
const only = process.argv.slice(2);
const unknown = only.filter((name) => !TESTS.includes(name));
if (unknown.length) {
  console.error(`Unknown check: ${unknown.join(", ")}. Choose from: ${TESTS.join(", ")}`);
  process.exit(2);
}

const failed = [];
for (const name of TESTS.filter((t) => !only.length || only.includes(t))) {
  console.log(`\n▶ ${name} (tests/live/${name}.live.mjs)`);
  const run = spawnSync(process.execPath, [join(HERE, `${name}.live.mjs`)], { stdio: "inherit" });
  if (run.status !== 0) failed.push(name);
}
console.log(failed.length ? `\nSupabase checks failed: ${failed.join(", ")}` : "\nAll Supabase checks passed");
process.exit(failed.length ? 1 : 0);
