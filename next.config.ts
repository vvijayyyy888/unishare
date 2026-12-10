import path from "node:path";
import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

/** The Supabase project (database, auth, storage and signed file links), from the public URL. */
const supabase = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    return "";
  }
})();

/**
 * Content Security Policy: what the browser may load and run. Only this app and
 * the Supabase project; no other sites. Scripts need 'unsafe-inline' because the
 * pages are prerendered (Next.js's inline scripts and the theme script can't
 * carry a per-request nonce), and the dev server also needs 'unsafe-eval'.
 *
 * It's sent as Content-Security-Policy-Report-Only for now: nothing is blocked,
 * and every violation is logged by /api/csp-report ("[csp]" in the server log).
 * To enforce it, set CSP_HEADER below to "Content-Security-Policy". (Enforcing
 * also enables upgrade-insecure-requests, which report-only mode ignores.)
 */
type CspHeader = "Content-Security-Policy" | "Content-Security-Policy-Report-Only";
const CSP_HEADER = "Content-Security-Policy-Report-Only" as CspHeader;
const enforcing = CSP_HEADER === "Content-Security-Policy";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Signed links to files and previews are on the Supabase project; downloads and
  // exports (mind map images) use data: and blob: URLs.
  `img-src 'self' data: blob: ${supabase}`,
  `media-src 'self' blob: ${supabase}`,
  "font-src 'self' data:",
  `connect-src 'self' ${supabase} ${supabase.replace(/^http/, "ws")}`,
  // The PDF viewer's worker is served by this app.
  "worker-src 'self' blob:",
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(enforcing && !isDev ? ["upgrade-insecure-requests"] : []),
  "report-uri /api/csp-report",
]
  .join("; ")
  .replace(/\s+/g, " ");

const securityHeaders = [
  // No other site may show these pages in a frame (clickjacking).
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // No camera, microphone or location: nothing in the app records or locates.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
  // Production only: browsers remember to use HTTPS for two years (ignored on plain http://localhost).
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
];

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
    // `next dev` / `next build` remind about Next.js releases that fix security advisories.
    agentUpgrade: "security",
  },
  cacheComponents: true,
  partialPrefetching: true,
  // pdf.js runs on the server too (reading a long PDF's pages for the tutor): loaded as it is, not bundled.
  serverExternalPackages: ["pdfjs-dist"],
  turbopack: {
    // Pin the workspace root to this project so a stray lockfile in a parent
    // folder (e.g. C:\dev\package-lock.json) can't be picked as the root.
    root: path.resolve(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // The Pro plan's early-access page is gone: old links go to the landing page for good (308).
  // Redirects run before proxy.ts, so this needs no sign-in, and a query string such as ?plan=pro
  // is simply carried along and ignored.
  async redirects() {
    return [{ source: "/early-access", destination: "/", permanent: true }];
  },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      // Pages only: API responses and static files don't need a policy.
      { source: "/((?!api|_next/static|_next/image|favicon.ico).*)", headers: [{ key: CSP_HEADER, value: csp }] },
    ];
  },
};

export default nextConfig;
