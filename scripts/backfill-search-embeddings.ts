// Embed the public materials uploaded before Browse's meaning search existed (or whose embedding failed or is
// out of date). Review only unless asked to run:
//
//   npm run backfill:search             counts what would be embedded and estimates the cost; changes nothing
//   npm run backfill:search -- --run    embeds them, 20 at a time, until done or today's cap is used up
//
// Needs SUPABASE_SERVICE_ROLE_KEY in .env.local; to run, also GEMINI_API_KEY and add_browse_semantic.sql.

import { planSearchBackfill, runSearchBackfill, type SearchCandidate } from "@/lib/ai/search-backfill";
import { defaultSearchDeps, SEARCH_MATERIAL_COLUMNS, toSearchMaterial } from "@/lib/ai/search-embedding";
import { createAdminClient } from "@/lib/supabase/admin";

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;
type Result<T> = { data: T[] | null; error: { message: string; code?: string } | null };

function rowsOf<T>({ data, error }: Result<T>) {
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Small pages: one material's text can be hundreds of kilobytes. */
const PAGE = 50;

async function candidates(admin: Admin) {
  const list: SearchCandidate[] = [];
  let tableMissing = false;
  for (let from = 0; ; from += PAGE) {
    const materials = rowsOf(
      await admin
        .from("materials")
        .select(SEARCH_MATERIAL_COLUMNS)
        .eq("visibility", "public")
        .eq("moderation_status", "active")
        .order("created_at")
        .order("id")
        .range(from, from + PAGE - 1),
    );
    const ids = materials.map((m) => m.id);
    const courseIds = [...new Set(materials.flatMap((m) => (m.course_id ? [m.course_id] : [])))];
    const courses = courseIds.length ? rowsOf(await admin.from("courses").select("id, code, name, name_ko").in("id", courseIds)) : [];
    const summaries = ids.length
      ? rowsOf(await admin.from("ai_outputs").select("material_id, result").eq("tool", "summary").in("material_id", ids).order("created_at", { ascending: false }))
      : [];
    const stored = ids.length ? await admin.from("material_embeddings").select("material_id, source_hash").in("material_id", ids) : { data: [], error: null };
    // Before the migration there is no table yet: everything still needs embedding.
    if (stored.error && !["PGRST205", "42P01"].includes(stored.error.code ?? "")) throw new Error(stored.error.message);
    tableMissing ||= !!stored.error;

    for (const m of materials) {
      list.push({
        id: m.id,
        material: toSearchMaterial(
          m,
          courses.find((c) => c.id === m.course_id),
          summaries.find((s) => s.material_id === m.id)?.result,
        ),
        storedHash: stored.data?.find((s) => s.material_id === m.id)?.source_hash ?? null,
      });
    }
    if (materials.length < PAGE) return { list, tableMissing };
  }
}

async function main() {
  const run = process.argv.includes("--run");
  const admin = createAdminClient();
  if (!admin) throw new Error("Set SUPABASE_SERVICE_ROLE_KEY in .env.local first.");

  const { list, tableMissing } = await candidates(admin);
  const plan = planSearchBackfill(list);
  const cap = (await admin.from("app_settings").select("value").eq("key", "embedding_daily_limit").maybeSingle()).data?.value ?? 10_000;
  console.log(`Public materials: ${list.length}; already up to date: ${plan.upToDate}`);
  console.log(`To embed: ${plan.todo.length} (one embedding each) in ${plan.requests} requests`);
  console.log(`About ${plan.tokens.toLocaleString("en-US")} tokens: about $${plan.dollars.toFixed(2)}. Daily cap: ${cap.toLocaleString("en-US")} embeddings.`);
  if (tableMissing) console.log("add_browse_semantic.sql hasn't been run yet: run it before --run.");
  if (!run) {
    console.log("Review only: nothing was changed. Add --run to embed them (npm run backfill:search -- --run).");
    return;
  }
  if (tableMissing) return;

  const deps = defaultSearchDeps();
  if (!deps) throw new Error("Set GEMINI_API_KEY in .env.local first.");
  const done = await runSearchBackfill(plan.todo, deps, console.log);
  console.log(`Embedded: ${done.embedded}; failed: ${done.failed}`);
  if (done.stopped === "limit") console.log("Stopped: today's embedding cap is used up. Run again tomorrow (UTC), or raise embedding_daily_limit.");
  if (done.stopped === "not_configured") console.log("Stopped: Gemini rejected the API key. Check GEMINI_API_KEY.");
  if (done.failed) console.log("Run it again to retry the ones that failed.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
