import { Fragment } from "react";
import IntentLink from "../IntentLink";
import { landing } from "@/lib/landing";
import HeroStage from "../hero/HeroStage";

/** Headline (its words rise in one after another), one sentence, two buttons, and the animated story beside them (below them on smaller screens). */
export default function Hero() {
  const t = landing.hero;
  const words = t.title.split(" ");
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden">
      <div className="lp-hero-backdrop" aria-hidden="true" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-20 pt-10 sm:px-6 sm:pt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.05fr)] lg:gap-8 lg:pb-24 lg:pt-16">
        <div>
          <h1 id="hero-title" className="text-[2.6rem] font-semibold leading-[1.04] tracking-tight sm:text-6xl lg:text-[3.25rem]">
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
          <p className="mt-6 max-w-xl text-base leading-relaxed text-muted sm:text-lg">{t.text}</p>
          <div className={`lp-hero-lead mt-8 flex flex-wrap gap-3`}>
            <IntentLink href="/signup" className="btn-primary px-6 py-3" data-magnetic="">
              {t.primary}
            </IntentLink>
            <a href="#how-it-works" className="btn-secondary px-6 py-3" data-magnetic="">
              {t.secondary}
            </a>
          </div>
          <p className={`lp-hero-lead mt-5 text-sm text-muted`}>
            <IntentLink href="/browse" className="link font-normal text-muted">
              {t.browse}
            </IntentLink>
          </p>
        </div>
        <div className="lp-hero-stage min-w-0">
          <HeroStage />
        </div>
      </div>
    </section>
  );
}
