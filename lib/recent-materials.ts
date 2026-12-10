// The materials last opened on this device, for Home's "Continue" row. One list per
// account, so someone else logging in on a shared computer doesn't see yours.
// Storage can be blocked or full: then there is simply no row.

/** More than Home shows, so it can still fill the row when some are no longer available. */
const KEPT = 8;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const key = (userId: string) => `unishare:recent-materials:${userId}`;

/** Material ids, the last opened first. */
export function readRecent(userId: string): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key(userId)) ?? "[]");
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string" && UUID.test(id)).slice(0, KEPT) : [];
  } catch {
    return [];
  }
}

export function rememberOpened(userId: string, materialId: string) {
  try {
    const rest = readRecent(userId).filter((id) => id !== materialId);
    localStorage.setItem(key(userId), JSON.stringify([materialId, ...rest].slice(0, KEPT)));
  } catch {
    // Blocked or full: not remembered.
  }
}
