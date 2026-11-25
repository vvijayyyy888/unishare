import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/**
 * Crawlers may read the public pages. Private and API routes are off limits.
 * /browse stays crawlable so search engines see its noindex tag.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/auth/", "/admin", "/upload", "/profile", "/library", "/my-uploads", "/early-access", "/material-unavailable"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
