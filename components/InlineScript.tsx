"use client";

/**
 * An inline script that runs while the browser reads the server's HTML, before
 * the first paint. When React draws the page in the browser instead (a 404 page,
 * which Next.js renders client-side), it becomes an inert text/plain block: React
 * never runs scripts it creates, and warns about them in development. This is the
 * InlineScript helper from Next.js's "Preventing flash before hydration" guide.
 */
export default function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
