import { landing } from "@/lib/landing";
import FeatureRow from "../FeatureRow";
import SectionHeading from "../SectionHeading";
import { estimatedHeight } from "../section-size";

/**
 * Three steps, centred under the heading and joined by lines that draw in when the list scrolls
 * into view. On phones (under 768px) they are one swipe row of three cards with dots instead
 * (FeatureRow.tsx, landing.css), and there are no lines between them.
 */
export default function HowItWorks() {
  const t = landing.how;
  return (
    <section id={t.id} aria-labelledby={`${t.id}-title`} className="scroll-mt-16 border-t border-border lp-section" style={estimatedHeight([559, 498], 625, 580)}>
      <div className="lp-pad mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
        <SectionHeading id={`${t.id}-title`} eyebrow={t.eyebrow} title={t.title} />
        <FeatureRow name="how" label={t.rowLabel} dot={t.dot} count={t.steps.length}>
          <ol className="lp-how-steps lp-how-row mt-14 grid gap-12 md:grid-cols-3 md:gap-8" data-reveal="">
            {t.steps.map((step, i) => (
              <li key={step.title} className="relative md:text-center" style={{ "--i": i } as React.CSSProperties}>
                {i < t.steps.length - 1 && <span aria-hidden="true" className="lp-how-connector" />}
                <span className="relative z-10 grid h-12 w-12 place-items-center rounded-full border border-border bg-background text-base font-semibold md:mx-auto">
                  {i + 1}
                </span>
                <h3 className="mt-5 text-xl font-semibold tracking-tight md:text-balance">{step.title}</h3>
                <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted md:mx-auto">{step.text}</p>
              </li>
            ))}
          </ol>
        </FeatureRow>
      </div>
    </section>
  );
}
