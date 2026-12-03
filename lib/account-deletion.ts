// Account deletion (Settings → Account → Delete account), as the server runs it. The steps are here
// with their dependencies passed in (app/api/account/delete/route.ts wires in Supabase), so tests can
// run them with fakes. The order matters:
//  1. who: the user from the session, never from the request body;
//  2. a limit on attempts, stored in the database;
//  3. the typed confirmation: their email address or DELETE;
//  4. fresh authentication: the current password, or for accounts without one (Google sign-in)
//     a sign-in within the last 10 minutes;
//  5. the list of their files in Storage, by their own folder (nothing is deleted yet);
//  6. their data, in one database transaction (delete_account_data);
//  7. the files;
//  8. the auth user (which also removes anything left that references it).
// A failure in 7 or 8 leaves the account in place and can simply be retried: 6 is harmless to repeat
// and 5 lists the folder again.

export const DELETE_WORD = "DELETE";
export const MAX_DELETION_ATTEMPTS_PER_HOUR = 5;
export const RECENT_SIGN_IN_MS = 10 * 60 * 1000;

export interface DeletionUser {
  id: string;
  email: string | null;
  /** Signs in with email and password (not only with Google). */
  hasPassword: boolean;
  lastSignInAt: string | null;
}

export interface DeletionDeps {
  /** The signed-in user, from the session cookie; null when there is none. */
  user: DeletionUser | null;
  /** Records an attempt; returns this user's attempts in the last hour, this one included. */
  noteAttempt(userId: string): Promise<number>;
  verifyPassword(email: string, password: string): Promise<boolean>;
  /** Storage paths under the user's folder. */
  listFiles(userId: string): Promise<string[]>;
  deleteData(userId: string): Promise<unknown>;
  removeFiles(paths: string[]): Promise<void>;
  deleteAuthUser(userId: string): Promise<void>;
  now?: () => number;
}

export type DeletionCode = "signed_out" | "too_many" | "confirm" | "password" | "reauth" | "files" | "data" | "files_left" | "user_left";
export type DeletionResult = { status: number; body: { ok: true } | { error: string; code: DeletionCode } };

const fail = (status: number, code: DeletionCode, error: string): DeletionResult => ({ status, body: { error, code } });

/** The confirmation is their email address (any capitals) or the word DELETE. */
export function confirmationMatches(typed: string, email: string | null): boolean {
  const t = typed.trim();
  if (t === DELETE_WORD) return true;
  return !!email && t.toLowerCase() === email.trim().toLowerCase();
}

export async function deleteAccount(input: unknown, deps: DeletionDeps): Promise<DeletionResult> {
  const user = deps.user;
  if (!user) return fail(401, "signed_out", "Please log in again.");

  const attempts = await deps.noteAttempt(user.id);
  if (attempts > MAX_DELETION_ATTEMPTS_PER_HOUR) return fail(429, "too_many", "Too many attempts. Please wait an hour, then try again.");

  const body = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const confirm = typeof body.confirm === "string" ? body.confirm : "";
  if (!confirmationMatches(confirm, user.email)) return fail(400, "confirm", `Type your email address or ${DELETE_WORD} to confirm.`);

  if (user.hasPassword) {
    const password = typeof body.password === "string" ? body.password : "";
    const ok = !!password && !!user.email && (await deps.verifyPassword(user.email, password));
    if (!ok) return fail(403, "password", "That password isn't right.");
  } else {
    const signedInAt = user.lastSignInAt ? Date.parse(user.lastSignInAt) : Number.NaN;
    const now = deps.now?.() ?? Date.now();
    if (!(now - signedInAt <= RECENT_SIGN_IN_MS)) {
      return fail(403, "reauth", "For your safety, sign in again, then delete your account within 10 minutes.");
    }
  }

  let files: string[];
  try {
    // Only this user's own folder, whatever the listing returns.
    files = (await deps.listFiles(user.id)).filter((path) => path.startsWith(`${user.id}/`));
  } catch {
    return fail(500, "files", "We couldn't reach the file storage. Nothing was deleted; please try again.");
  }
  try {
    await deps.deleteData(user.id);
  } catch {
    return fail(500, "data", "We couldn't delete your data. Nothing was deleted; please try again.");
  }
  try {
    if (files.length) await deps.removeFiles(files);
  } catch {
    return fail(500, "files_left", "Your data was deleted, but some files are still being removed. Please try again.");
  }
  try {
    await deps.deleteAuthUser(user.id);
  } catch {
    return fail(500, "user_left", "Your data was deleted, but your sign-in couldn't be removed yet. Please try again.");
  }
  return { status: 200, body: { ok: true } };
}
