import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { AFTER_LOGIN } from "@/lib/auth";
import { BROWSE_PARAMS } from "@/lib/browse-filters";
import { isSupabaseConfigured, supabaseEnv } from "@/lib/supabase/env";

// Pages that need a signed-in user, and auth pages signed-in users should skip.
const PROTECTED = ["/home", "/upload", "/profile", "/my-uploads", "/library", "/settings/account", "/settings/feedback"];
const AUTH_ONLY = ["/login", "/signup"];
/** Admin-only pages: outsiders get a 404, never a login prompt (the pages' existence isn't revealed). */
const ADMIN = ["/admin"];
/** A material page: /materials/<id>. */
const MATERIAL_PAGE = /^\/materials\/([^/]+)\/?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const matches = (pathname: string, paths: string[]) =>
  paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));

/** Refreshes the Supabase session on every request and guards protected pages. */
export async function proxy(request: NextRequest) {
  // Browse moved from / to /browse. Old links with its filters (/?q=…&uni=…) move there
  // for good, with the same query string. Other queries (such as utm_ tags) stay on /.
  const old = request.nextUrl;
  if (old.pathname === "/" && BROWSE_PARAMS.some((key) => old.searchParams.has(key))) {
    return NextResponse.redirect(new URL(`/browse${old.search}`, request.url), 308);
  }
  // The landing page is the same for everyone and stays static: no session is read for it here.
  // Its header checks in the browser whether to offer "Open app" (components/landing/HeaderClient.tsx).
  if (old.pathname === "/") return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  if (!isSupabaseConfigured) return response;

  const { url, anonKey } = supabaseEnv();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        // No-cache headers so one user's session cookie is never cached for another.
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // Must run before anything else: validates the JWT and refreshes it if expired.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const { pathname, search } = request.nextUrl;

  const redirectTo = (path: string) => {
    const target = NextResponse.redirect(new URL(path, request.url));
    // Keep any refreshed session cookies on the redirect.
    response.cookies.getAll().forEach((c) => target.cookies.set(c));
    return target;
  };

  if (!signedIn && matches(pathname, PROTECTED)) {
    return redirectTo(`/login?next=${encodeURIComponent(pathname + search)}`);
  }
  // Admin pages: everyone else gets a real 404 (status code included), decided here before
  // the page shell is sent. is_admin() reads the caller's own profile in the database.
  if (matches(pathname, ADMIN)) {
    const { data: isAdmin } = signedIn ? await supabase.rpc("is_admin") : { data: false };
    if (isAdmin !== true) {
      const target = NextResponse.rewrite(new URL("/not-found/admin", request.url));
      response.cookies.getAll().forEach((c) => target.cookies.set(c));
      return target;
    }
  }
  if (signedIn && matches(pathname, AUTH_ONLY)) {
    const next = request.nextUrl.searchParams.get("next");
    // Already signed in: the page they were heading to, or the usual place. Other query parameters are ignored.
    return redirectTo(next && next.startsWith("/") && !next.startsWith("//") ? next : AFTER_LOGIN);
  }
  // Material pages: someone who can't see the material (deleted, someone else's private one,
  // hidden or removed by moderation, or a wrong link) gets a real 404 with the "no longer
  // available" page. Decided here, before anything about the material is sent; the database's
  // own rules decide what this visitor may see. A failed lookup lets the page handle it.
  // Only for page loads (Sec-Fetch-Dest "document"), where the status code matters. A link
  // inside the app fetches the page with JavaScript ("empty"); the page then makes the same
  // check itself and shows the same message (app/materials/[id]/not-found.tsx), so the extra
  // lookup is skipped. Clients that don't send the header (crawlers, link checkers) count as
  // page loads.
  const materialId = pathname.match(MATERIAL_PAGE)?.[1];
  const fetchDest = request.headers.get("sec-fetch-dest");
  if (materialId !== undefined && (!fetchDest || fetchDest === "document")) {
    const { data: visible, error } = UUID.test(materialId)
      ? await supabase.from("materials").select("id").eq("id", materialId).maybeSingle()
      : { data: null, error: null };
    if (!visible && !error) {
      const target = NextResponse.rewrite(new URL("/material-unavailable", request.url));
      response.cookies.getAll().forEach((c) => target.cookies.set(c));
      return target;
    }
  }

  return response;
}

// Next.js reads this at build time, so it must be written out literally (no variables).
export const config = {
  matcher: [
    // Everything except static assets and images, and material pages (below). Also skip
    // /api/convert: it checks the session itself, and proxy would otherwise buffer (and cut
    // off) uploads above its 10 MB body limit.
    "/((?!_next/static|_next/image|favicon.ico|api/convert|api/csp-report|materials/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mjs)$).*)",
    // Material pages, except link prefetches: those only fetch the empty page shell, and the
    // access check (one database lookup) runs when the page is actually opened.
    {
      source: "/materials/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "next-router-segment-prefetch" },
      ],
    },
  ],
};
