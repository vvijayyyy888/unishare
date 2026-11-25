import type { CSSProperties } from "react";

/**
 * A landing section's height (px) on phones, tablets (768px wide and up) and
 * desktops (1024px and up), measured at 412, 768 and 1280px. The browser uses it
 * until it has drawn the section (see .lp-section in landing.css), so it only
 * needs to be close; re-measure if a section changes a lot.
 */
export const estimatedHeight = (phone: number, tablet: number, desktop: number) =>
  ({ "--lp-h": `${phone}px`, "--lp-h-md": `${tablet}px`, "--lp-h-lg": `${desktop}px` }) as CSSProperties;
