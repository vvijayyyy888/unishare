import IntentLink from "../IntentLink";
import { landing } from "@/lib/landing";
import { estimatedHeight } from "../section-size";

/** The closing call to action. */
export default function CtaBand() {
  const t = landing.cta;
  return (
    <section aria-labelledby="cta-title" className="border-t border-border lp-section" style={estimatedHeight([481, 428], 587, 532)}>
      <div className="lp-pad mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="on-primary-surface rounded-[2rem] bg-primary px-6 py-14 text-center text-on-primary sm:px-12 sm:py-20" data-reveal="">
          <h2 id="cta-title" className="lp-h2 font-semibold tracking-tight">
            {t.title}
          </h2>
          <p className="mx-auto mt-4 max-w-md text-base text-on-primary-muted sm:text-lg">{t.text}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <IntentLink href="/signup" data-auth="login" className="inline-flex items-center justify-center rounded-full bg-on-primary px-6 py-3 text-sm font-medium text-primary transition-opacity hover:opacity-90" data-magnetic="">
              {t.primary}
            </IntentLink>
            <IntentLink href="/browse" className="inline-flex items-center justify-center rounded-full border border-on-primary/40 px-6 py-3 text-sm font-medium transition-colors hover:bg-on-primary/10" data-magnetic="">
              {t.secondary}
            </IntentLink>
          </div>
        </div>
      </div>
    </section>
  );
}
