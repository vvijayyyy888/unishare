// Prepare materials that were uploaded before retrieval existed (or whose processing failed) for the tutor's
// search. Review only unless asked to run:
//
//   npm run backfill:index             counts what would be done and estimates the cost; changes nothing
//   npm run backfill:index -- --run    does it, one material at a time, until done or today's cap is used up
//
// Needs add_tutor_retrieval.sql, SUPABASE_SERVICE_ROLE_KEY and (to run) GEMINI_API_KEY in .env.local.

import { planBackfill, type Candidate } from "@/lib/ai/material-backfill";
import { indexMaterial, type IndexOutcome } from "@/lib/ai/material-index";
import { createAdminClient } from "@/lib/supabase/admin";

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

/** Every row of a query, a page at a time (the API returns at most so many at once). */
async function all<T>(size: number, page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < size) return rows;
  }
}

async function candidates(admin: Admin): Promise<Candidate[]> {
  const statuses = await all(1000, (from, to) => admin.from("material_index").select("material_id, status, updated_at").order("material_id").range(from, to));
  const status = new Map(statuses.map((s) => [s.material_id, s]));
  // Small pages: one material's text can be hundreds of kilobytes.
  const materials = await all(20, (from, to) => admin.from("materials").select("id, extracted_text").order("created_at").order("id").range(from, to));
  return materials.map((m) => ({
    id: m.id,
    chars: m.extracted_text.trim().length,
    status: status.get(m.id)?.status ?? null,
    updatedAt: status.get(m.id)?.updated_at ?? null,
  }));
}

async function main() {
  const run = process.argv.includes("--run");
  const admin = createAdminClient();
  if (!admin) throw new Error("Set SUPABASE_SERVICE_ROLE_KEY in .env.local first.");

  const plan = planBackfill(await candidates(admin));
  const cap = (await admin.from("app_settings").select("value").eq("key", "embedding_daily_limit").maybeSingle()).data?.value ?? 10_000;
  console.log(`Short materials (sent to the tutor whole): ${plan.short}`);
  console.log(`Long materials already prepared: ${plan.ready}; being prepared now: ${plan.running}`);
  console.log(`Long materials to prepare: ${plan.todo.length}`);
  console.log(
    `About ${plan.chunks.toLocaleString("en-US")} chunks (embeddings) in ${plan.requests.toLocaleString("en-US")} requests, ` +
      `${plan.tokens.toLocaleString("en-US")} tokens: about $${plan.dollars.toFixed(2)}. Daily cap: ${cap.toLocaleString("en-US")} embeddings.`,
  );
  if (!run) {
    console.log("Review only: nothing was changed. Add --run to prepare them (npm run backfill:index -- --run).");
    return;
  }

  const counts: Partial<Record<IndexOutcome, number>> = {};
  for (const [i, material] of plan.todo.entries()) {
    const outcome = await indexMaterial(material.id, { retryFailed: true });
    counts[outcome] = (counts[outcome] ?? 0) + 1;
    console.log(`${i + 1}/${plan.todo.length} ${material.id}: ${outcome}`);
    if (outcome === "unavailable") {
      console.log("Stopped: check GEMINI_API_KEY and that add_tutor_retrieval.sql has been run.");
      break;
    }
    if (outcome === "limit") {
      console.log("Stopped: today's embedding cap is used up. Run again tomorrow (UTC), or raise embedding_daily_limit.");
      break;
    }
  }
  console.log("Done:", counts);
  if (counts.busy) console.log("Some were rate limited and are part way through: run this again after 10 minutes.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
