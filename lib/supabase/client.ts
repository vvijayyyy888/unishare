import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./database.types";
import { supabaseEnv } from "./env";

/**
 * Supabase client for Client Components. Session is kept in cookies shared with the server.
 * Responses are never cached by the browser: what a page shows depends on who is signed in
 * (Browse hides your own uploads), so every read goes to the database with the current session.
 */
export function createClient() {
  const { url, anonKey } = supabaseEnv();
  // createBrowserClient returns a singleton in the browser, so calling this often is cheap.
  return createBrowserClient<Database>(url, anonKey, {
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
}
