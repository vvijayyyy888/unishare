// What /api/activity (app/api/activity/route.ts) does when the browser says something happened. The
// cookie and database parts are passed in, so the order of the steps can be tested: the limit, then a
// view already counted today stops here, and only then is the database asked.
import { createHash } from "node:crypto";
import { dayInTimeZone, noteView, viewCounted } from "./activity";
import { allow, type Hits } from "./rate-limit";

/** Reports one signed-in user may send (to one server instance). A batch upload is at most 20 files. */
export const REPORT_LIMIT = { perMinute: 30, perHour: 300 } as const;

export type Report = { kind: "view" | "upload" | "save"; materialId: string };

export interface ReportDeps {
  /** The activity-views cookie as the browser sent it. */
  cookie: string | undefined;
  setCookie(value: string): void;
  /** Whether it's theirs to count: a material they can see, or one they just made or saved. */
  mayCount(report: Report): Promise<boolean>;
  /** Their saved timezone; null when this server can't read it (no service role key). */
  timeZone(): Promise<string | null>;
  record(kind: Report["kind"], day?: string): void;
  now(): Date;
}

const recent: Hits = new Map();

/** The status to answer with: 429 over the limit, otherwise 204 whether or not it counted. */
export async function handleReport(userId: string, report: Report, deps: ReportDeps, hits: Hits = recent): Promise<204 | 429> {
  const now = deps.now();
  if (!allow(hits, userId, now.getTime(), REPORT_LIMIT)) return 429;

  if (report.kind !== "view") {
    if (await deps.mayCount(report)) deps.record(report.kind);
    return 204;
  }

  // Before any database call: a view this browser has counted today has nothing left to do.
  const hash = createHash("sha256").update(`${userId}:${report.materialId}`).digest("base64url").slice(0, 11);
  if (viewCounted(deps.cookie, hash, now)) return 204;
  if (!(await deps.mayCount(report))) return 204;
  const zone = await deps.timeZone();
  if (zone === null) return 204;
  const day = dayInTimeZone(now, zone);
  const cookie = noteView(deps.cookie, day, zone, hash);
  if (!cookie) return 204;
  deps.setCookie(cookie);
  // The day goes along, so the timezone isn't read a second time.
  deps.record("view", day);
  return 204;
}
