import { landing } from "@/lib/landing";
import FeatureRow from "../FeatureRow";
import Icon, { type IconName } from "../Icon";
import SectionHeading from "../SectionHeading";
import { estimatedHeight } from "../section-size";

function Card({ icon, title, text, index, wide = false }: { icon: IconName; title: string; text: string; index: number; wide?: boolean }) {
  return (
    <li
      data-tilt=""
      data-nudge-browse=""
      className={`spotlight-card group relative glass-card overflow-hidden rounded-3xl border border-border p-6 ${wide ? "sm:col-span-2 lg:col-span-4 lg:flex lg:items-center lg:gap-8 lg:p-8" : ""}`}
      style={{ "--i": index % 4 } as React.CSSProperties}
    >
      <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full border border-border bg-background">
        <Icon name={icon} />
      </span>
      <div className="relative">
        <h3 className={`font-semibold tracking-tight ${wide ? "mt-4 text-xl lg:mt-0" : "mt-5 text-lg"}`}>{title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
      </div>
    </li>
  );
}

/** Eight feature cards, and a wide ninth block for privacy and moderation. A click on any of them takes the visitor back up to "or browse materials without an account" (LandingMotion.tsx). */
export default function Features() {
  const t = landing.features;
  return (
    <section id={t.id} aria-labelledby={`${t.id}-title`} className="scroll-mt-16 border-t border-border lp-section" style={estimatedHeight([635, 612], 1603, 1146)}>
      <div className="lp-pad mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
        <SectionHeading id={`${t.id}-title`} eyebrow={t.eyebrow} title={t.title} text={t.text} />
        {/* From 768px the grid below, unchanged; on phones one swipe row with dots (FeatureRow.tsx, landing.css). */}
        <FeatureRow label={t.rowLabel} dot={t.dot} count={t.cards.length + 1}>
          <ul className="lp-feat-row mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-reveal-group="">
            {t.cards.map((card, i) => (
              <Card key={card.title} icon={card.icon as IconName} title={card.title} text={card.text} index={i} />
            ))}
            <Card icon={t.trust.icon as IconName} title={t.trust.title} text={t.trust.text} index={0} wide />
          </ul>
        </FeatureRow>
      </div>
    </section>
  );
}
