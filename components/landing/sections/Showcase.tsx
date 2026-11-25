import { landing } from "@/lib/landing";
import SectionHeading from "../SectionHeading";
import { estimatedHeight } from "../section-size";

/** Where a card sits in the fan: spread sideways, the outer ones lower and turned. */
function fanPosition(i: number, n: number) {
  const offset = i - (n - 1) / 2;
  return { "--i": i, "--x": `${offset * 11.5}rem`, "--y": `${Math.abs(offset) * 0.9}rem`, "--r": `${offset * 4}deg` } as React.CSSProperties;
}

/** Sample material cards (clearly labelled, not real) fanned out, floating gently. */
export default function Showcase() {
  const t = landing.showcase;
  return (
    <section aria-labelledby="showcase-title" className="overflow-hidden border-t border-border lp-section" style={estimatedHeight(1190, 1250, 785)}>
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
        <SectionHeading id="showcase-title" eyebrow={t.eyebrow} title={t.title} text={t.text} center />
        <ul className={`lp-fan mt-14`} aria-label={t.note} data-reveal="">
          {t.cards.map((card, i) => (
            <li key={card.title} className="lp-fan-card" style={fanPosition(i, t.cards.length)}>
              <article className={`lp-fan-inner rounded-2xl border border-border bg-card p-4 shadow-[var(--frame-shadow)]`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-subtle px-2 py-0.5 text-[11px] font-medium">{card.type}</span>
                  <span className="rounded-full border border-dashed border-field-border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
                    {t.sample}
                  </span>
                </div>
                <h3 className="mt-3 text-sm font-semibold leading-snug">{card.title}</h3>
                <p className="mt-1 text-xs text-muted">{card.course}</p>
                <p className="mt-3 text-[11px] text-muted">
                  {t.university} · {card.term}
                </p>
              </article>
            </li>
          ))}
        </ul>
        <p className="mt-10 text-center text-xs text-muted">{t.note}</p>
      </div>
    </section>
  );
}
