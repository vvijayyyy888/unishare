import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { supabaseEnv } from "./env";

let warned = false;

/**
 * Supabase client with the service role key, which bypasses Row Level Security.
 * Server only, for writes users must not be able to make themselves (the shared
 * AI cache). Returns null when SUPABASE_SERVICE_ROLE_KEY isn't set.
 */
export function createAdminClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceKey) {
    if (!warned) console.warn("[supabase] SUPABASE_SERVICE_ROLE_KEY is not set, so AI results won't be cached.");
    warned = true;
    return null;
  }
  return createClient<Database>(supabaseEnv().url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
