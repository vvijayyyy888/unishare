import "server-only";
import { createClient as createSupabaseClient, type User } from "@supabase/supabase-js";
import type { DeletionUser } from "./account-deletion";
import { BUCKET } from "./materials";
import type { createAdminClient } from "./supabase/admin";
import { supabaseEnv } from "./supabase/env";
import { createClient } from "./supabase/server";

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

/** JSON that is never cached (it's about one person). */
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** The body of a request as JSON, read up to `limit` characters; undefined when it's too long or not JSON. */
export async function readJson(request: Request, limit: number): Promise<unknown> {
  const text = await request.text();
  if (text.length > limit) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The signed-in user, checked with Supabase (never taken from the request body), and the cookie client. */
export async function sessionUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, user: data.user };
}

/** Signs in with email and password (Google-only accounts have no password). */
export function hasPassword(user: User): boolean {
  const providers = user.app_metadata?.providers;
  return (Array.isArray(providers) && providers.includes("email")) || !!user.identities?.some((i) => i.provider === "email");
}

export function deletionUser(user: User | null): DeletionUser | null {
  if (!user) return null;
  return { id: user.id, email: user.email ?? null, hasPassword: hasPassword(user), lastSignInAt: user.last_sign_in_at ?? null };
}

/**
 * Whether this is the account's current password: a sign-in on a separate client that keeps no
 * session, closed again straight away (only that session, not the person's others).
 */
export async function passwordIsRight(email: string, password: string): Promise<boolean> {
  const { url, anonKey } = supabaseEnv();
  const check = createSupabaseClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data, error } = await check.auth.signInWithPassword({ email, password });
  if (error || !data.session) return false;
  await check.auth.signOut({ scope: "local" }).catch(() => {});
  return true;
}

const PAGE = 1000;

/** Every file under a user's folder in the documents bucket (originals and their previews). */
export async function listUserFiles(admin: Admin, userId: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(prefix: string, depth: number) {
    if (depth > 8) return;
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await admin.storage.from(BUCKET).list(prefix, { limit: PAGE, offset, sortBy: { column: "name", order: "asc" } });
      if (error) throw error;
      for (const entry of data ?? []) {
        const path = `${prefix}/${entry.name}`;
        // Folders come back without an id.
        if (!entry.id) await walk(path, depth + 1);
        else out.push(path);
      }
      if (!data || data.length < PAGE) break;
    }
  }
  await walk(userId, 0);
  return out;
}

export async function removeFiles(admin: Admin, paths: string[]) {
  for (let i = 0; i < paths.length; i += 500) {
    const { error } = await admin.storage.from(BUCKET).remove(paths.slice(i, i + 500));
    if (error) throw error;
  }
}
