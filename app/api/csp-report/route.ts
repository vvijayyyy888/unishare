// Content Security Policy violation reports (the policy is report-only for now,
// see next.config.ts). Each one is logged as "[csp] …" so violations can be
// fixed before the policy is enforced. Query strings and fragments are dropped:
// signed file links carry access tokens.

const MAX_BYTES = 20_000;

const withoutQuery = (value: unknown) => (typeof value === "string" ? value.replace(/[?#].*$/, "").slice(0, 300) : undefined);

/** Both formats: the older "csp-report" object, and the Reporting API's list of { body }. */
function details(report: unknown) {
  if (!report || typeof report !== "object") return null;
  const r = report as Record<string, unknown>;
  const body = (r["csp-report"] ?? r.body ?? r) as Record<string, unknown>;
  return {
    directive: (body["effective-directive"] ?? body.effectiveDirective ?? body["violated-directive"]) as string | undefined,
    blocked: withoutQuery(body["blocked-uri"] ?? body.blockedURL),
    page: withoutQuery(body["document-uri"] ?? body.documentURL),
    source: withoutQuery(body["source-file"] ?? body.sourceFile),
    line: body["line-number"] ?? body.lineNumber,
    sample: typeof body["script-sample"] === "string" ? body["script-sample"].slice(0, 80) : undefined,
  };
}

export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > MAX_BYTES) return new Response(null, { status: 413 });
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  for (const report of (Array.isArray(parsed) ? parsed : [parsed]).slice(0, 10)) {
    const info = details(report);
    if (info) console.warn("[csp] report-only violation", JSON.stringify(info));
  }
  return new Response(null, { status: 204 });
}
