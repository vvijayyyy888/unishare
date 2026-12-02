import type { CSSProperties } from "react";

/**
 * A landing section's height (px) on phones, tablets (768px wide and up) and
 * desktops (1024px and up). The browser uses it until it has drawn the section
 * (see .lp-section in landing.css), so it only needs to be close; re-measure if a
 * section changes a lot. Tablets and desktops: measured at 768 and 1280px. Phones:
 * one number (measured at 412px), or, for a section whose height changes with the
 * width, [height at 360px, height at 412px]: the estimate then follows the width
 * between the two (and holds the 412px value beyond), so a jump to a section further
 * down the page lands where it should on a small phone and on a 412px one (the width
 * Lighthouse emulates) alike.
 */
export const estimatedHeight = (phone: number | readonly [number, number], tablet: number, desktop: number) => {
  const phoneHeight = typeof phone === "number" ? `${phone}px` : `calc(${phone[0]}px + (clamp(360px, 100vw, 412px) - 360px) * ${((phone[1] - phone[0]) / 52).toFixed(3)})`;
  return { "--lp-h": phoneHeight, "--lp-h-md": `${tablet}px`, "--lp-h-lg": `${desktop}px` } as CSSProperties;
};
