// Lists the third-party packages UniShare ships (its production dependencies and
// everything they pull in) with their versions and licences, for /licenses.
// Reads package-lock.json only, never the network, so it works offline. Runs
// before every build (npm's "prebuild"). If anything goes wrong it keeps the
// previous list and lets the build continue.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "lib", "generated", "licenses.json");

try {
  const lock = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8"));
  const direct = new Set(Object.keys(lock.packages?.[""]?.dependencies ?? {}));
  const seen = new Map();
  for (const [path, info] of Object.entries(lock.packages ?? {})) {
    if (!path.startsWith("node_modules/") || info.dev || info.devOptional) continue;
    const name = info.name ?? path.slice(path.lastIndexOf("node_modules/") + "node_modules/".length);
    const key = `${name}@${info.version}`;
    if (!seen.has(key)) {
      seen.set(key, { name, version: info.version, license: info.license ?? "Unknown", direct: direct.has(name) && path === `node_modules/${name}` });
    }
  }
  const packages = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  const json = `${JSON.stringify({ count: packages.length, packages }, null, 1)}\n`;
  mkdirSync(dirname(OUT), { recursive: true });
  if (!existsSync(OUT) || readFileSync(OUT, "utf8") !== json) writeFileSync(OUT, json);
  console.log(`licenses: ${packages.length} packages listed in lib/generated/licenses.json`);
} catch (err) {
  console.warn(`licenses: couldn't update lib/generated/licenses.json (${err.message}); keeping the previous list.`);
  if (!existsSync(OUT)) {
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, `${JSON.stringify({ count: 0, packages: [] })}\n`);
  }
}
