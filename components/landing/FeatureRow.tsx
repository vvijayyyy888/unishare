"use client";

import { useEffect, useRef, useState } from "react";

const PHONE = "(max-width: 767px)";

/**
 * Under 768px the Features cards are one horizontal swipe row: CSS scroll snap does the
 * scrolling (landing.css). This adds only what CSS can't: the row as a focusable, labelled
 * region that the Left and Right arrow keys move one card at a time, and a dot per card
 * that follows the scroll and jumps to its card. From 768px it adds nothing: no region, no
 * tab stop, the dots hidden, the grid as it was.
 *
 * The How it works steps are the same kind of row (name="how"). The rules are shared, but the
 * class names differ (lp-feat-* or lp-how-*), so the two rows can be told apart.
 */
export default function FeatureRow({ label, dot, count, name = "feat", children }: { label: string; dot: string; count: number; name?: "feat" | "how"; children: React.ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const [phone, setPhone] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const media = matchMedia(PHONE);
    const sync = () => setPhone(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  // The active card: the one snapped to the start of the row (the last one once the row is at its end).
  useEffect(() => {
    const el = row.current;
    if (!el || !phone) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const cards = el.querySelectorAll("li");
      const step = cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : 1;
      setActive(el.scrollLeft >= el.scrollWidth - el.clientWidth - 2 ? cards.length - 1 : Math.round(el.scrollLeft / step));
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(update);
    };
    update();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [phone]);

  const go = (i: number) => {
    const el = row.current;
    const card = el?.querySelectorAll("li")[Math.max(0, Math.min(count - 1, i))];
    if (!el || !card) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: card.offsetLeft - (parseFloat(getComputedStyle(el).scrollPaddingLeft) || 0), behavior: reduced ? "instant" : "smooth" });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    go(active + (e.key === "ArrowRight" ? 1 : -1));
  };

  return (
    <>
      <div ref={row} className={`lp-${name}-scroller`} {...(phone ? { role: "region", "aria-label": label, tabIndex: 0, onKeyDown } : {})}>
        {children}
      </div>
      <div className={`lp-${name}-dots`}>
        {Array.from({ length: count }, (_, i) => (
          <button
            key={i}
            type="button"
            className={`lp-${name}-dot`}
            aria-label={dot.replace("{n}", String(i + 1)).replace("{total}", String(count))}
            aria-current={i === active ? "true" : undefined}
            onClick={() => go(i)}
          >
            <span />
          </button>
        ))}
      </div>
    </>
  );
}
