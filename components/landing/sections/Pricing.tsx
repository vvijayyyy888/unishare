import IntentLink from "../IntentLink";
import { landing } from "@/lib/landing";
import Icon from "../Icon";
import SectionHeading from "../SectionHeading";
import { estimatedHeight } from "../section-size";

/**
 * Free (what exists today) and Pro (planned: no price, no payment, nothing that
 * looks like checkout). Pro's button leads to sign-up or login with ?plan=pro;
 * after signing in, /early-access records the interest.
 */
export default function Pricing() {
  const t = landing.pricing;
  const { free, pro } = t;
  return (
    <section id={t.id} aria-labelledby={`${t.id}-title`} className="scroll-mt-16 border-t border-border lp-section" style={estimatedHeight(1350, 930, 930)}>
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
        <SectionHeading id={`${t.id}-title`} eyebrow={t.eyebrow} title={t.title} text={t.text} center />
        <div className="mx-auto mt-12 grid max-w-4xl gap-4 md:grid-cols-2" data-reveal-group="">
          {/* Free */}
          <article data-tilt="" className="spotlight-card relative flex flex-col overflow-hidden rounded-3xl border border-border bg-card p-7 sm:p-8" style={{ "--i": 0 } as React.CSSProperties}>
            <h3 className="relative text-lg font-semibold">{free.name}</h3>
            <p className="relative mt-4 text-4xl font-semibold tracking-tight">{free.price}</p>
            <p className="relative mt-2 text-sm text-muted">{free.tagline}</p>
            <ul className="relative mt-6 flex-1 space-y-3 text-sm">
              {free.items.map((item) => (
                <li key={item} className="flex gap-3">
                  <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <IntentLink href={free.href} className="btn-secondary relative mt-8 w-full py-3" data-magnetic="">
              {free.cta}
            </IntentLink>
            <p className="invisible relative mt-3 text-center text-xs" aria-hidden="true">
              .
            </p>
          </article>

          {/* Pro: highlighted, coming soon */}
          <article
            data-tilt=""
            className="spotlight-card spotlight-inverse on-primary-surface relative flex flex-col overflow-hidden rounded-3xl border border-primary bg-primary p-7 text-on-primary sm:p-8"
            style={{ "--i": 1 } as React.CSSProperties}
          >
            <div className="relative flex items-center justify-between gap-3">
              <h3 className="text-lg font-semibold">{pro.name}</h3>
              <span className="rounded-full border border-on-primary/30 px-2.5 py-0.5 text-xs font-semibold">{pro.badge}</span>
            </div>
            <p className="relative mt-4 text-4xl font-semibold tracking-tight">{pro.price}</p>
            <p className="relative mt-2 text-sm text-on-primary-muted">{pro.tagline}</p>
            <p className="relative mt-6 text-xs font-semibold uppercase tracking-[0.14em] text-on-primary-muted">{pro.plannedLabel}</p>
            <ul className="relative mt-3 flex-1 space-y-3 text-sm">
              {pro.items.map((item) => (
                <li key={item} className="flex gap-3">
                  <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0 rounded-full border border-on-primary" />
                  <span>
                    {item} <span className="text-on-primary-muted">({pro.plannedLabel.toLowerCase()})</span>
                  </span>
                </li>
              ))}
            </ul>
            <IntentLink
              href={pro.href}
              className="relative mt-8 inline-flex w-full items-center justify-center gap-2 rounded-full bg-on-primary px-5 py-3 text-sm font-medium text-primary transition-opacity hover:opacity-90"
              data-magnetic=""
            >
              {pro.cta}
            </IntentLink>
            <p className="relative mt-3 text-center text-xs text-on-primary-muted">
              {pro.loginText}{" "}
              <IntentLink href={pro.loginHref} className="font-medium text-on-primary underline underline-offset-4">
                {pro.loginLink}
              </IntentLink>
            </p>
          </article>
        </div>
        <p className="mt-6 text-center text-xs text-muted">{t.note}</p>
      </div>
    </section>
  );
}
