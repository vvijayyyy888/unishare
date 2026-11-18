// Shared by the live database checks (npm run test:db) and the browser checks
// (npm run test:e2e). Environment variables come from the environment first,
// then from .env.local. Values are never printed.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const require = createRequire(join(ROOT, "package.json"));
export const { createClient } = require("@supabase/supabase-js");

/** What the live and browser checks need: the project's URL, its public key and its service-role key. */
export const SUPABASE_ENV = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"];

/** The app the browser checks talk to (start it with `npm run dev` first). */
export const BASE_URL = (process.env.E2E_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** Load .env.local (without overriding real environment variables) and stop with a clear message if any name is missing. */
export function loadEnv(names = SUPABASE_ENV) {
  const file = join(ROOT, ".env.local");
  if (existsSync(file)) {
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/\s+#.*$/, "").trim();
    }
  }
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length) {
    console.error(`Missing environment variables: ${missing.join(", ")}.\nSet them in your shell or in .env.local (see README.md → Tests).`);
    process.exit(2);
  }
}

const noSession = { auth: { persistSession: false } };
export const adminClient = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, noSession);
export const anonClient = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, noSession);

/** A results table; finish() prints it and sets a failing exit code when anything failed. */
export function reporter() {
  const results = [];
  return {
    results,
    check(test, ok, detail = "") {
      results.push({ test, result: ok ? "PASS" : "FAIL", detail: String(detail ?? "").slice(0, 100) });
    },
    skip(test, why) {
      results.push({ test, result: "SKIP", detail: why });
    },
    error(err) {
      results.push({ test: "script", result: "ERROR", detail: String(err?.message ?? err).slice(0, 200) });
    },
    finish() {
      console.table(results);
      const failed = results.filter((r) => r.result === "FAIL" || r.result === "ERROR").length;
      const skipped = results.filter((r) => r.result === "SKIP").length;
      console.log(failed ? `${failed} FAILED of ${results.length}` : `ALL ${results.length - skipped} PASSED${skipped ? ` (${skipped} skipped)` : ""}`);
      if (failed) process.exitCode = 1;
      return failed;
    },
  };
}
