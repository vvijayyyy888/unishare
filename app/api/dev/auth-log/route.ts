import type { NextRequest } from "next/server";

const clip = (v: unknown, max = 500) => (typeof v === "string" ? v.slice(0, max) : undefined);

/**
 * Development-only sink so auth errors from the browser also show up in the
 * `next dev` terminal. Returns 404 in production builds.
 */
export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV !== "development") return new Response(null, { status: 404 });

  const body = (await request.json().catch(() => null)) as {
    action?: unknown;
    error?: { name?: unknown; status?: unknown; code?: unknown; message?: unknown };
    context?: Record<string, unknown>;
  } | null;
  if (!body) return new Response(null, { status: 400 });

  // Only log known fields so this can't be used to dump arbitrary data.
  const error = {
    name: clip(body.error?.name, 80),
    status: typeof body.error?.status === "number" ? body.error.status : undefined,
    code: clip(body.error?.code, 80),
    message: clip(body.error?.message),
  };
  const context = Object.fromEntries(
    Object.entries(body.context ?? {}).slice(0, 5).map(([k, v]) => [k.slice(0, 40), clip(v, 120)]),
  );
  console.error(`[auth] ${clip(body.action, 60) ?? "unknown"} failed (browser)`, error, context);
  return new Response(null, { status: 204 });
}
