// A per-user ceiling on how often something may be asked, kept in this server instance's memory
// (so each instance counts its own). For what only needs a ceiling, not exact accounting.

/** When each user's recent requests were. */
export type Hits = Map<string, number[]>;

const HOUR = 3_600_000;

/** Count this request, unless the user is over a limit. */
export function allow(hits: Hits, userId: string, now: number, limit: { perMinute: number; perHour: number }): boolean {
  const recent = (hits.get(userId) ?? []).filter((at) => now - at < HOUR);
  const ok = recent.length < limit.perHour && recent.filter((at) => now - at < 60_000).length < limit.perMinute;
  if (ok) recent.push(now);
  hits.set(userId, recent);
  // Users who haven't asked for an hour are forgotten.
  if (hits.size > 5_000) for (const [id, times] of hits) if (now - (times.at(-1) ?? 0) >= HOUR) hits.delete(id);
  return ok;
}
