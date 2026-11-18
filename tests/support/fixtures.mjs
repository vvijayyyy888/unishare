// Temporary accounts and data for the live and browser checks. Everything made
// here is deleted by cleanup(): call it in a `finally` block so a failed check
// leaves nothing behind. Accounts use @example.com addresses and are created
// already confirmed, so no email is sent.
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { join } from "node:path";
import { ROOT, adminClient, anonClient } from "./env.mjs";

const require = createRequire(join(ROOT, "package.json"));

export function testData() {
  const admin = adminClient();
  const userIds = [];
  const courseIds = [];

  /** A confirmed account, signed in through the API as `db` (Row Level Security applies). */
  async function makeUser(name, metadata = {}) {
    const email = `unishare-test-${randomUUID().slice(0, 8)}@example.com`;
    const password = randomUUID();
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: name, ...metadata },
    });
    if (error) throw error;
    userIds.push(data.user.id);
    const db = anonClient();
    const signIn = await db.auth.signInWithPassword({ email, password });
    if (signIn.error) throw signIn.error;
    return { id: data.user.id, name, email, password, db };
  }

  /** A course added with the service role (so no account owns it); deleted by cleanup(). */
  async function makeCourse(fields) {
    const { data, error } = await admin.from("courses").insert(fields).select("id").single();
    if (error) throw error;
    courseIds.push(data.id);
    return data.id;
  }

  /** Deletes the test accounts' materials and files, the courses and unlisted universities they added, then the accounts. */
  async function cleanup() {
    const done = { users: 0, materials: 0, files: 0, courses: 0, universities: 0 };
    for (const id of userIds) {
      const gone = await admin.from("materials").delete().eq("uploader_id", id).select("id");
      done.materials += gone.data?.length ?? 0;
    }
    for (const id of userIds) {
      const gone = await admin.from("courses").delete().eq("created_by", id).select("id");
      done.courses += gone.data?.length ?? 0;
    }
    for (const id of courseIds) {
      const gone = await admin.from("courses").delete().eq("id", id).select("id");
      done.courses += gone.data?.length ?? 0;
    }
    for (const id of userIds) {
      // Signing up with a university that isn't in the list adds it, unverified.
      const gone = await admin.from("universities").delete().eq("created_by", id).eq("verified", false).select("id");
      done.universities += gone.data?.length ?? 0;
      done.files += await removeFolder(admin, id);
      if (!(await admin.auth.admin.deleteUser(id)).error) done.users++;
    }
    return done;
  }

  return { admin, makeUser, makeCourse, cleanup };
}

/** Every file under a storage folder of the documents bucket, however deep. */
async function removeFolder(admin, prefix) {
  const bucket = admin.storage.from("documents");
  const { data } = await bucket.list(prefix, { limit: 1000 });
  let removed = 0;
  const files = [];
  for (const entry of data ?? []) {
    if (entry.id === null) removed += await removeFolder(admin, `${prefix}/${entry.name}`);
    else files.push(`${prefix}/${entry.name}`);
  }
  if (files.length) removed += (await bucket.remove(files)).data?.length ?? 0;
  return removed;
}

/**
 * Signs in the way the browser does and returns the session cookie, for calling
 * the app's API routes (fetch with `headers: { cookie }`) as that user.
 */
export async function sessionCookie(user) {
  const { createServerClient } = require("@supabase/ssr");
  const jar = new Map();
  const ssr = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach((c) => jar.set(c.name, c.value)),
    },
  });
  const { error } = await ssr.auth.signInWithPassword({ email: user.email, password: user.password });
  if (error) throw error;
  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}

/** The term the upload form starts on, by the Korean academic calendar (as termOf in lib/courses.ts). */
export function currentTerm(date = new Date()) {
  const month = date.getMonth() + 1;
  if (month >= 3 && month <= 6) return "spring";
  if (month >= 7 && month <= 8) return "summer";
  if (month >= 9) return "fall";
  return "winter";
}
