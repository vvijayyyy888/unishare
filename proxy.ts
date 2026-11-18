import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured, supabaseEnv } from "@/lib/supabase/env";

// Pages that need a signed-in user, and auth pages signed-in users should skip.
const PROTECTED = ["/upload", "/profile", "/my-uploads", "/library"];
const AUTH_ONLY = ["/login", "/signup"];
/** Admin-only pages: outsiders get a 404, never a login prompt (the pages' existence isn't revealed). */
const ADMIN = ["/admin"];

const matches = (pathname: string, paths: string[]) =>
  paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));

/** Refreshes the Supabase session on every request and guards protected pages. */
export async function proxy(request: NextRequest) {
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
    return redirectTo(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
  }

  return response;
}

export const config = {
  // Skip static assets and images. Also skip /api/convert: it checks the session itself,
  // and proxy would otherwise buffer (and cut off) uploads above its 10 MB body limit.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/convert|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mjs)$).*)"],
};
