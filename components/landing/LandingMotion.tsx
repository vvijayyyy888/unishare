"use client";

import { useEffect } from "react";

const MAX_TILT = 4; // degrees
const LIFT = -4; // px
const MAGNET = 0.18; // share of the distance to the pointer
const MAX_PULL = 6; // px

/**
 * The landing page's motion, all in one place and with no per-frame React state:
 * - reveal: blocks with [data-reveal] / [data-reveal-group] get [data-revealed] once in view;
 * - in-page links: every section is drawn before the jump (html[data-lp-all]; see landing-script.ts);
 * - pause: [data-motion-root] blocks get [data-paused] when off-screen or the tab is hidden;
 * - pointer: cards with [data-tilt] follow the pointer (spotlight, tilt, lift) and
 *   [data-magnetic] buttons lean towards it. Only with a mouse or trackpad, never with
 *   reduced motion; one update per animation frame.
 */
export default function LandingMotion() {
  // Reveal once in view. (The flag tells the page's inline script, landing-script.ts,
  // that this has started: a window property, not an attribute, so the whole page
  // isn't restyled for it.)
  useEffect(() => {
    (window as Window & { __lpMotion?: boolean }).__lpMotion = true;
    const blocks = document.querySelectorAll<HTMLElement>("[data-reveal], [data-reveal-group]");
    if (!("IntersectionObserver" in window)) {
      blocks.forEach((b) => b.setAttribute("data-revealed", ""));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-revealed", "");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.12 },
    );
    blocks.forEach((b) => observer.observe(b));
    return () => observer.disconnect();
  }, []);

  // In-page links (#pricing and so on): sections the browser hasn't drawn yet only
  // have an estimated height, so a click on one draws them all first and the jump
  // lands exactly. The page's inline script (landing-script.ts) listens from the
  // start; this covers arriving here without a full page load. Like that one, it
  // stays for the life of the document and does nothing on other pages.
  useEffect(() => {
    const w = window as Window & { __lpLinks?: number };
    if (w.__lpLinks) return;
    w.__lpLinks = 1;
    // Capture phase: before the link's own handler starts the scroll.
    document.addEventListener(
      "click",
      (e) => {
        const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href*='#']") : null;
        if (link && link.hash && link.pathname === location.pathname && document.querySelector("[data-landing]")) {
          document.documentElement.setAttribute("data-lp-all", "");
        }
      },
      true,
    );
  }, []);

  // Pause loops that are off-screen, and everything while the tab is hidden.
  useEffect(() => {
    const roots = [...document.querySelectorAll<HTMLElement>("[data-motion-root]")];
    const visible = new Set<Element>();
    const update = () => roots.forEach((r) => r.toggleAttribute("data-paused", document.hidden || !visible.has(r)));
    const observer =
      "IntersectionObserver" in window
        ? new IntersectionObserver((entries) => {
            for (const e of entries) {
              if (e.isIntersecting) visible.add(e.target);
              else visible.delete(e.target);
            }
            update();
          })
        : null;
    if (observer) roots.forEach((r) => observer.observe(r));
    else roots.forEach((r) => visible.add(r));
    document.addEventListener("visibilitychange", update);
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  // Pointer effects.
  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!fine.matches || calm.matches) return;

    let frame = 0;
    let last: PointerEvent | null = null;
    let card: HTMLElement | null = null;
    let magnet: HTMLElement | null = null;

    const release = (el: HTMLElement | null, vars: string[]) => {
      if (!el) return;
      el.removeAttribute("data-pointer");
      vars.forEach((v) => el.style.removeProperty(v));
    };

    const apply = () => {
      frame = 0;
      const e = last;
      if (!e) return;
      const target = e.target instanceof Element ? e.target : null;

      const nextCard = target?.closest<HTMLElement>("[data-tilt]") ?? null;
      if (nextCard !== card) {
        release(card, ["--px", "--py", "--rx", "--ry", "--lift"]);
        card = nextCard;
      }
      if (card) {
        const r = card.getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        card.setAttribute("data-pointer", "");
        card.style.setProperty("--px", `${x}px`);
        card.style.setProperty("--py", `${y}px`);
        card.style.setProperty("--rx", `${((r.height / 2 - y) / r.height) * MAX_TILT * 2}deg`);
        card.style.setProperty("--ry", `${((x - r.width / 2) / r.width) * MAX_TILT * 2}deg`);
        card.style.setProperty("--lift", `${LIFT}px`);
      }

      const nextMagnet = target?.closest<HTMLElement>("[data-magnetic]") ?? null;
      if (nextMagnet !== magnet) {
        release(magnet, ["--mx", "--my"]);
        magnet = nextMagnet;
      }
      if (magnet) {
        const r = magnet.getBoundingClientRect();
        const clamp = (v: number) => Math.max(-MAX_PULL, Math.min(MAX_PULL, v));
        magnet.style.setProperty("--mx", `${clamp((e.clientX - (r.left + r.width / 2)) * MAGNET)}px`);
        magnet.style.setProperty("--my", `${clamp((e.clientY - (r.top + r.height / 2)) * MAGNET)}px`);
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      last = e;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      last = null;
      release(card, ["--px", "--py", "--rx", "--ry", "--lift"]);
      release(magnet, ["--mx", "--my"]);
      card = magnet = null;
    };

    document.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      onLeave();
    };
  }, []);

  return null;
}
