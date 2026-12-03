import { deleteAccount } from "@/lib/account-deletion";
import { deletionUser, json, listUserFiles, passwordIsRight, readJson, removeFiles, sessionUser } from "@/lib/account-server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Deletes the signed-in user's account (Settings → Account → Delete account). Who it is comes from
 * the session, never from the request. The steps and their order are in lib/account-deletion.ts:
 * attempt limit, typed confirmation, fresh authentication, then the data (one transaction), the
 * files, and the auth user. The service role is used only here, on the server.
 */
export async function POST(request: Request) {
  const { supabase, user } = await sessionUser();
  const admin = createAdminClient();
  if (user && !admin) return json({ error: "Deleting accounts isn't set up on this server yet." }, 503);
  const body = await readJson(request, 2000);

  try {
    const result = await deleteAccount(body, {
      user: deletionUser(user),
      noteAttempt: async (id) => {
        const { data, error } = await admin!.rpc("note_account_deletion_attempt", { p_user: id });
        if (error) throw error;
        return Number(data ?? 0);
      },
      verifyPassword: passwordIsRight,
      listFiles: (id) => listUserFiles(admin!, id),
      deleteData: async (id) => {
        const { error } = await admin!.rpc("delete_account_data", { p_user: id });
        if (error) throw error;
      },
      removeFiles: (paths) => removeFiles(admin!, paths),
      deleteAuthUser: async (id) => {
        const { error } = await admin!.auth.admin.deleteUser(id);
        if (error) throw error;
      },
    });
    // The session belonged to the deleted user: sign out on this device (clears the cookies).
    if (result.status === 200) await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    else if (result.status >= 500 && "code" in result.body) console.error("[account] deletion stopped at:", result.body.code);
    return json(result.body, result.status);
  } catch (err) {
    // Most likely add_settings_feedback.sql hasn't been run yet (the attempt counter is missing).
    console.error("[account] deletion unavailable:", (err as { code?: string })?.code ?? "unknown");
    return json({ error: "Deleting accounts isn't available right now. Nothing was deleted." }, 503);
  }
}
