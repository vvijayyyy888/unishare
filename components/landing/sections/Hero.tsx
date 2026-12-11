import { Fragment } from "react";
import IntentLink from "../IntentLink";
import DotField from "../DotField";
import Logo from "@/components/Logo";
import { landing } from "@/lib/landing";

/**
 * Text first, all centred, under the logo: the headline (its words rise in one after another), one
 * sentence, the two buttons and a link for people who only want to look around. The main
 * button, "Start free", is the big one (.lp-cta in landing.css); "See how it works" is
 * smaller and quieter (.lp-cta-quiet). That link
 * (#hero-browse, .lp-browse) is italic; a click on a feature block scrolls back up to it and
 * gives it a pop (LandingMotion.tsx).
 *
 * The empty .lp-hero-end at the very end is a marker: the hero stays hidden until it has been
 * read (see .lp-hero-inner in landing.css), so a slow connection can't show a half-arrived,
 * half-centred headline that then jumps.
 */
export default function Hero() {
  const t = landing.hero;
  const words = t.title.split(" ");
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden">
      <div className="lp-hero-backdrop" aria-hidden="true">
        <DotField />
      </div>
      <div className="lp-hero-inner relative mx-auto flex max-w-6xl flex-col items-center px-4 pb-12 pt-12 text-center sm:px-6 sm:pb-24 sm:pt-20">
        <Logo variant="hero" className="mb-6" />
        <h1 id="hero-title" className="lp-hero-title font-semibold tracking-tight">
          {/* The spaces sit between the words: inside an inline-block a trailing space is dropped. */}
          {words.map((word, i) => (
            <Fragment key={i}>
              {i > 0 && " "}
              <span className="lp-hero-word" style={{ "--i": i } as React.CSSProperties}>
                {word}
              </span>
            </Fragment>
          ))}
        </h1>
        {/* Not animated: visible from the first paint (it's the largest text on phones). */}
        <p className="lp-hero-sub mt-6 text-muted">{t.text}</p>
        <div className="lp-hero-lead lp-hero-actions">
          <IntentLink href="/signup" className="btn-primary lp-cta" data-magnetic="">
            {t.primary}
          </IntentLink>
          <a href="#how-it-works" className="btn-secondary lp-cta-quiet" data-magnetic="">
            {t.secondary}
          </a>
        </div>
        <p className="lp-hero-lead mt-3 text-muted">
          <IntentLink href="/browse" id="hero-browse" className="link lp-browse inline-flex min-h-12 items-center font-normal text-muted">
            {t.browse}
          </IntentLink>
        </p>
        <span className="lp-hero-end" />
      </div>
    </section>
  );
}
