import { landing, type FeatureId } from "@/lib/landing";
import SectionHeading from "../SectionHeading";
import TourStage from "../scenes/TourStage";
import { TourSkeleton } from "../scenes/TourShell";
import { estimatedHeight } from "../section-size";

/**
 * "Features in motion": an animated example per feature. The interactive stage
 * loads only when the section comes near (TourStage); the text version below is
 * part of the page, so it reads without JavaScript or animation.
 */
export default function FeatureTour() {
  const t = landing.motion;
  const ids = Object.keys(t.scenes) as FeatureId[];
  return (
    <section id={t.id} aria-labelledby={`${t.id}-title`} className="scroll-mt-16 border-t border-border lp-section" style={estimatedHeight(920, 1230, 1190)}>
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
        <SectionHeading id={`${t.id}-title`} eyebrow={t.eyebrow} title={t.title} text={t.text} />
        <div className="mt-12">
          <TourStage skeleton={<TourSkeleton />} />
        </div>
        <details className="group mt-8 rounded-2xl border border-border bg-card">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-5 py-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            {t.textVersion}
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </summary>
          <dl className="grid gap-x-10 gap-y-6 border-t border-border px-5 py-6 sm:grid-cols-2">
            {ids.map((id) => (
              <div key={id}>
                <dt className="text-sm font-semibold">{t.scenes[id].name}</dt>
                <dd className="mt-1.5">
                  <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-muted">
                    {t.scenes[id].bullets.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    </section>
  );
}
