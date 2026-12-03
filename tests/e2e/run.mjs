// npm run test:e2e: browser and HTTP checks against the running app, one file
// after another. Needs:
//   • the app running: npm run dev in another terminal (or E2E_BASE_URL);
//   • NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and
//     SUPABASE_SERVICE_ROLE_KEY (environment or .env.local): the checks make
//     temporary @example.com accounts and data, and delete them at the end;
//   • Microsoft Edge or Google Chrome installed (E2E_BROWSER, E2E_BROWSER_PATH).
// Run some: npm run test:e2e -- browse books
// Opt-in parts: E2E_TEST_AI=1 (makes a few real AI calls), E2E_TEST_ADMIN=1
// (makes a temporary account an admin to test the moderation tools).
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BASE_URL, loadEnv } from "../support/env.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const TESTS = ["landing", "tour", "mobile", "hero", "features", "authdialog", "settings", "showcase", "not-found", "headers", "upload", "browse", "books", "moderation", "ai"];

loadEnv();
const only = process.argv.slice(2);
const unknown = only.filter((name) => !TESTS.includes(name));
if (unknown.length) {
  console.error(`Unknown check: ${unknown.join(", ")}. Choose from: ${TESTS.join(", ")}`);
  process.exit(2);
}
try {
  await fetch(BASE_URL, { redirect: "manual", signal: AbortSignal.timeout(60_000) });
} catch {
  console.error(`The app isn't running at ${BASE_URL}. Start it with npm run dev (or set E2E_BASE_URL), then run this again.`);
  process.exit(2);
}

const failed = [];
for (const name of TESTS.filter((t) => !only.length || only.includes(t))) {
  console.log(`\n▶ ${name} (tests/e2e/${name}.e2e.mjs)`);
  const run = spawnSync(process.execPath, [join(HERE, `${name}.e2e.mjs`)], { stdio: "inherit" });
  if (run.status !== 0) failed.push(name);
}
console.log(failed.length ? `\nBrowser checks failed: ${failed.join(", ")}` : "\nAll browser checks passed");
process.exit(failed.length ? 1 : 0);
