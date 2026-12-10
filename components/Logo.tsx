// The UniShare mark: a U under a solid dot and an open ring, in a 64 × 64 box. Its colours are the
// two logo tokens (app/globals.css), so it follows the theme. The tab and home screen icons
// (app/icon.svg, app/apple-icon.png, app/favicon.ico) are the same drawing, saved as files.

const U = "M18 20 V36 a14 14 0 0 0 28 0 V20";

const SIZES = { inherit: "", xs: "text-xs", md: "text-lg", lg: "text-xl", xl: "text-2xl" } as const;

export type LogoSize = keyof typeof SIZES;

/**
 * "full" is the mark with the name beside it; "mark" is the symbol alone. The mark is sized from the
 * text size, which `size` sets ("inherit" takes it from around the logo).
 */
export default function Logo({ variant = "full", size = "lg", className = "" }: { variant?: "mark" | "full"; size?: LogoSize; className?: string }) {
  const full = variant === "full";
  const mark = (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      // Beside the name it takes no side margin of its own (the drawing has some), so the two sit close,
      // and it is no taller than the line of text, so nothing around the logo moves.
      className={`size-[1.5em] shrink-0 ${full ? "-mx-[0.25em] -my-[0.1em]" : ""}`}
      {...(full ? { "aria-hidden": true } : { role: "img", "aria-label": "UniShare" })}
    >
      <path d={U} className="stroke-(--logo-primary)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="18" cy="12" r="6" className="fill-(--logo-accent)" />
      <circle cx="46" cy="12" r="4.5" className="stroke-(--logo-accent)" strokeWidth="3" />
    </svg>
  );
  return (
    // "logo" lets the narrow top bar let the name go (app/globals.css).
    <span className={`logo inline-flex items-center gap-[0.32em] align-top font-medium tracking-tight text-foreground ${SIZES[size]} ${className}`}>
      {mark}
      {/* The visible name is what the logo is called. */}
      {full && <span>UniShare</span>}
    </span>
  );
}

/** The mark as SVG text in the colours given, for pictures drawn outside a page (the share images). */
export function markSvg(primary: string, accent: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none"><path d="${U}" stroke="${primary}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="18" cy="12" r="6" fill="${accent}"/><circle cx="46" cy="12" r="4.5" stroke="${accent}" stroke-width="3"/></svg>`;
}
