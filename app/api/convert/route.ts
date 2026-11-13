import type { NextRequest } from "next/server";
import { ConversionError, convertOnServer, isServerConversionConfigured } from "@/lib/convert";
import {
  contentMatchesFormat,
  DAILY_SERVER_CONVERSIONS,
  detectFormat,
  findConversion,
  FORMAT_INFO,
  formatBytes,
  MAX_CONVERT_BYTES,
  outputFileName,
  SUPPORTED_LIST,
} from "@/lib/convert-formats";
import { createClient } from "@/lib/supabase/server";

// Office conversions can take a while on the provider.
export const maxDuration = 120;

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status: number) => json({ error }, status);

/** Today's remaining server conversions for the signed-in user (or null if unknown). */
async function remainingToday(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const startOfDayUtc = new Date();
  startOfDayUtc.setUTCHours(0, 0, 0, 0);
  const query = () =>
    supabase
      .from("conversions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("created_at", startOfDayUtc.toISOString());
  // Previews (add_file_previews.sql) have their own limit; before that migration there's no "kind".
  let { count, error } = await query().eq("kind", "convert");
  if (error) ({ count, error } = await query());
  if (error) return null;
  return Math.max(0, DAILY_SERVER_CONVERSIONS - (count ?? 0));
}

/** Lets the page show whether server conversions are available and how many are left. */
export async function GET() {
  const serverEnabled = isServerConversionConfigured();
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return json({ serverEnabled, signedIn: false, remaining: null, limit: DAILY_SERVER_CONVERSIONS });
  const remaining = await remainingToday(supabase, data.user.id);
  return json({ serverEnabled, signedIn: true, remaining, limit: DAILY_SERVER_CONVERSIONS });
}

export async function POST(request: NextRequest) {
  if (!isServerConversionConfigured()) {
    return fail("Server conversions aren't set up yet. Conversions that run in your browser still work.", 503);
  }

  // 1. Must be signed in (validated with the Auth server, not just the cookie).
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return fail("Please log in to use server conversions.", 401);

  // 2. Size, before reading the body when the client told us the length.
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_CONVERT_BYTES + 1024 * 1024) {
    return fail(`That file is too large. The limit is ${formatBytes(MAX_CONVERT_BYTES)}.`, 413);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("The upload was incomplete. Please try again.", 400);
  }
  const file = form.get("file");
  const to = String(form.get("to") ?? "");
  if (!(file instanceof File)) return fail("Please choose a file to convert.", 400);
  if (file.size === 0) return fail("That file is empty.", 400);
  if (file.size > MAX_CONVERT_BYTES) {
    return fail(`That file is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_CONVERT_BYTES)}.`, 413);
  }

  // 3. Type: extension must be supported, the target valid, and the contents must match.
  const from = detectFormat(file.name);
  if (!from) return fail(`We can't convert that type of file. Supported: ${SUPPORTED_LIST}.`, 415);
  const conversion = findConversion(from, to);
  if (!conversion) return fail(`${FORMAT_INFO[from].label} files can't be converted to "${to}".`, 400);
  if (conversion.where !== "server") return fail("That conversion runs in your browser, not on the server.", 400);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!contentMatchesFormat(from, bytes.subarray(0, 8192))) {
    return fail(`This file doesn't look like a real .${from} file. It may be renamed or damaged.`, 415);
  }

  // 4. Daily limit, claimed atomically in the database.
  const { data: claimId, error: claimError } = await supabase.rpc("claim_conversion", {
    daily_limit: DAILY_SERVER_CONVERSIONS,
  });
  if (claimError) {
    console.error("[convert] quota check failed", claimError);
    return fail(
      /claim_conversion|function|schema cache/i.test(claimError.message)
        ? "Server conversions need a database update. Run supabase/migrations/add_conversion_quota.sql."
        : "Couldn't check your daily limit. Please try again.",
      503,
    );
  }
  if (!claimId) {
    return fail(`You've used all ${DAILY_SERVER_CONVERSIONS} server conversions for today. Try again tomorrow (UTC).`, 429);
  }

  // 5. Convert. Nothing is written to disk or Storage; the provider job is deleted afterwards.
  try {
    const result = await convertOnServer({ bytes, fileName: file.name, from, to: conversion.to });
    const name = outputFileName(file.name, conversion.to);
    const remaining = await remainingToday(supabase, auth.user.id);
    return new Response(result.bytes, {
      headers: {
        "Content-Type": result.mime,
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
        "Cache-Control": "no-store",
        ...(remaining !== null ? { "X-Conversions-Remaining": String(remaining) } : {}),
      },
    });
  } catch (err) {
    // Failed conversions shouldn't use up the quota.
    await supabase.rpc("refund_conversion", { conversion_id: claimId });
    if (err instanceof ConversionError) return fail(err.message, err.status);
    console.error("[convert] unexpected", err);
    return fail("The conversion failed. Please try again.", 500);
  }
}
