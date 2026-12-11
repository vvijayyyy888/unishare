"use client";

import { useEffect, useRef, useState } from "react";
import { useFont, useLogoStyle } from "@/lib/appearance";
import { appFontClasses, loadDisplayFont } from "./load-fonts";

/** One melt and back (Wordmark.tsx), and the still start of it, in seconds. */
const CYCLE = 8;
const STILL_START = 1.44;
/** The name is fitted to this width of the drawing, whatever its font (Wordmark.tsx). */
const WIDTH = 330;
/** Left over from the width for spacing between the eight letters, so that heavy ones don't touch. */
const LETTER_ROOM = 7 * 3;
const PLAYED_KEY = "unishare:logo-played";
let played = false;

/** True once in a visit: the first wordmark on screen melts by itself. */
function firstPlay() {
  if (played) return false;
  played = true;
  try {
    if (sessionStorage.getItem(PLAYED_KEY)) return false;
    sessionStorage.setItem(PLAYED_KEY, "1");
  } catch {
    // Storage blocked: once per page load instead.
  }
  return true;
}

/** Sizes the name to the width and centres the drawing on it. Does nothing while the logo is hidden. */
function fit(svg: SVGSVGElement, text: SVGTextElement) {
  text.removeAttribute("textLength");
  text.setAttribute("font-size", "100");
  const natural = text.getComputedTextLength();
  const size = natural ? Math.min(92, (100 * (WIDTH - LETTER_ROOM)) / natural) : 68;
  text.setAttribute("font-size", size.toFixed(1));
  text.setAttribute("y", (100 + size * 0.355).toFixed(1));
  text.setAttribute("textLength", String(WIDTH));
  if (!natural) return;
  const box = text.getBBox();
  // The cap is drawn around x = 200: the box grows the same on both sides of it.
  const half = Math.max(200 - box.x, box.x + box.width - 200, 100) + 6;
  svg.setAttribute("viewBox", `${(200 - half).toFixed(1)} 55 ${(2 * half).toFixed(1)} 90`);
}

/**
 * Everything the logo does in the browser: the name's font and size, and the melt. The drawing itself
 * is plain markup (Logo.tsx), complete before any of this runs.
 */
export default function LogoMotion({
  variant,
  animate,
  className,
  children,
}: {
  variant: "wordmark" | "hero";
  animate: boolean;
  className: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const font = useFont();
  const logoStyle = useLogoStyle();
  const [fontClasses, setFontClasses] = useState("");

  useEffect(() => {
    const root = ref.current;
    const text = root?.querySelector<SVGTextElement>("[data-logo-text]");
    const svg = text?.ownerSVGElement;
    if (!root || !text || !svg) return;
    let live = true;
    const refit = () => {
      if (live) fit(svg, text);
    };
    const apply = async () => {
      let display: { family: string; weight: string } | null = null;
      try {
        if (logoStyle !== "match") display = await loadDisplayFont(logoStyle);
      } catch {
        // A logo font that can't be had: the name keeps the page's font ("Match my font").
      }
      // Settings' fonts are defined on the app's root; elsewhere the logo brings them along.
      if (!display && font !== "default" && font !== "system" && !root.closest("[data-app]")) {
        const classes = await appFontClasses().catch(() => "");
        if (live) setFontClasses(classes);
      }
      if (!live) return;
      text.style.fontFamily = display?.family ?? "";
      text.style.fontWeight = display?.weight ?? "";
      refit(); // lays the name out, which starts any font download it needs
      await document.fonts.ready;
      refit();
    };
    void apply();
    // A font that arrives later, and a logo that is shown later (a menu, a wider window).
    document.fonts.addEventListener("loadingdone", refit);
    const shown = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && refit());
    shown.observe(root);
    return () => {
      live = false;
      document.fonts.removeEventListener("loadingdone", refit);
      shown.disconnect();
    };
  }, [font, logoStyle]);

  useEffect(() => {
    const root = ref.current;
    const svg = root?.querySelector<SVGSVGElement>("[data-logo-word]");
    if (!root || !svg || !animate) return;
    const parts = [...svg.querySelectorAll<SVGAnimationElement>("animate")];
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    // In the drawing's own time, which stands still while it is paused.
    let until = 0;
    /** Starts a run, `skip` seconds in; nothing happens while one is running. */
    const play = (skip = 0) => {
      if (still.matches || svg.getCurrentTime() < until) return;
      parts.forEach((part) => part.beginElement());
      if (skip) svg.setCurrentTime(svg.getCurrentTime() + skip);
      until = variant === "hero" ? Infinity : svg.getCurrentTime() + CYCLE - skip;
    };
    const stop = () => {
      if (!until) return;
      until = 0;
      parts.forEach((part) => part.endElement());
    };
    // Frames are only drawn while the logo is on screen in a visible tab.
    const pace = () => {
      if (visible && !document.hidden) svg.unpauseAnimations();
      else svg.pauseAnimations();
    };
    const observer = new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      pace();
      if (visible && !still.matches && (variant === "hero" || firstPlay())) play();
    });
    observer.observe(root);
    const motionChanged = () => {
      if (still.matches) stop();
      else if (variant === "hero") play();
    };
    still.addEventListener("change", motionChanged);
    document.addEventListener("visibilitychange", pace);

    // Again on hover or keyboard focus (the link's, if it is in one), from where the melt begins.
    const target = variant === "wordmark" ? (root.closest<HTMLElement>("a, button") ?? root) : null;
    const replay = () => play(STILL_START);
    const focused = () => {
      if (target?.matches(":focus-visible")) replay();
    };
    target?.addEventListener("pointerenter", replay);
    target?.addEventListener("focus", focused);

    return () => {
      observer.disconnect();
      still.removeEventListener("change", motionChanged);
      document.removeEventListener("visibilitychange", pace);
      target?.removeEventListener("pointerenter", replay);
      target?.removeEventListener("focus", focused);
      stop();
    };
  }, [variant, animate]);

  return (
    <span ref={ref} role="img" aria-label="UniShare" className={`${className} ${fontClasses}`}>
      {children}
    </span>
  );
}
