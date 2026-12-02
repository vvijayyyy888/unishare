import { landing } from "@/lib/landing";
import SectionHeading from "../SectionHeading";
import { estimatedHeight } from "../section-size";

/** How each card floats: its own length (s), start (s), drift (px) and wobble (deg), so no two move together. */
const FLOAT = [
  [6.4, -1.2, 6, 0.5],
  [8.6, -4.1, 7, -0.45],
  [5.4, -2.6, 5, 0.4],
  [7.8, -5.9, 8, -0.5],
  [9, -0.7, 6, 0.45],
] as const;

/**
 * Sample material cards (clearly labelled, not real) in one fan at every width: the centre
 * card on top, the others overlapping more as the space shrinks. landing.css works it all
 * out from the fan's own width; here each card only gets its place in the row (--o, its
 * distance from the centre) and its float. A picture: nothing in it can be focused or
 * clicked, and it stops floating off-screen ([data-motion-root], LandingMotion.tsx).
 */
export default function Showcase() {
  const t = landing.showcase;
  const n = t.cards.length;
  return (
    <section aria-labelledby="showcase-title" className="border-t border-border lp-section" style={estimatedHeight([670, 609], 764, 777)}>
      <div className="lp-pad mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
        <SectionHeading id="showcase-title" eyebrow={t.eyebrow} title={t.title} text={t.text} />
        <div className="lp-fan-box" data-reveal="">
          <ul role="list" aria-label={t.listLabel} className="lp-fan" data-motion-root="">
            {t.cards.map((card, i) => {
              const o = i - (n - 1) / 2;
              const [duration, delay, drift, wobble] = FLOAT[i % FLOAT.length];
              const place = { "--o": o, "--a": Math.abs(o), zIndex: 2 * n - Math.round(2 * Math.abs(o)) } as React.CSSProperties;
              const float = { "--fd": `${duration}s`, "--fdelay": `${delay}s`, "--fy": `${drift}px`, "--fr": `${wobble}deg` } as React.CSSProperties;
              return (
                <li key={card.title} role="listitem" className="lp-fan-card" style={place}>
                  <div className={`lp-fan-inner${o > 0 ? " text-right" : ""}`} style={float}>
                    {/* Type and text sit against the card's outer edge, the part still showing when it is behind others. */}
                    <div className={`flex items-center justify-between gap-2${o > 0 ? " flex-row-reverse" : ""}`}>
                      <span className="rounded-full bg-subtle px-2 py-0.5 text-xs font-medium">{card.type}</span>
                      <span className="rounded-full border border-dashed border-field-border px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-muted">
                        {t.sample}
                      </span>
                    </div>
                    <p className="mt-3 text-sm font-semibold leading-snug">{card.title}</p>
                    <p className="mt-1 text-xs text-muted">{card.course}</p>
                    <p className="mt-auto pt-3 text-xs text-muted">
                      {t.university} · {card.term}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
        <p className="mt-10 text-center text-xs text-muted">{t.note}</p>
      </div>
    </section>
  );
}
