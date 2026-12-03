import { hasPassword, json, passwordIsRight, readJson, sessionUser } from "@/lib/account-server";
import { passwordProblem } from "@/lib/auth";

/**
 * Changes the signed-in user's password (Settings → Account). Needs the current password, checked
 * on the server with a separate sign-in that keeps no session. Google-only accounts have no password.
 */
export async function POST(request: Request) {
  const { supabase, user } = await sessionUser();
  if (!user) return json({ error: "Please log in again." }, 401);
  if (!user.email || !hasPassword(user)) return json({ error: "This account signs in with Google, so it has no password to change." }, 400);

  const body = await readJson(request, 2000);
  const v = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const current = typeof v.currentPassword === "string" ? v.currentPassword : "";
  const next = typeof v.newPassword === "string" ? v.newPassword : "";
  if (!current) return json({ error: "Enter your current password.", field: "current" }, 400);
  const problem = passwordProblem(next);
  if (problem) return json({ error: problem, field: "new" }, 400);
  if (next === current) return json({ error: "Choose a new password that's different from your current one.", field: "new" }, 400);

  if (!(await passwordIsRight(user.email, current))) return json({ error: "Your current password isn't right.", field: "current" }, 403);

  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) {
    if (error.code === "same_password") return json({ error: "Choose a new password that's different from your current one.", field: "new" }, 400);
    if (error.code === "weak_password") return json({ error: "That password is too easy to guess. Try a longer one.", field: "new" }, 400);
    console.error("[account] password change failed:", error.code ?? error.status);
    return json({ error: "Your password couldn't be changed. Please try again." }, 500);
  }
  return json({ ok: true });
}
