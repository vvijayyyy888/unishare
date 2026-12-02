import { landing } from "@/lib/landing";
import { EmptyStage, TOUR_ORDER, tourCopy, tourItems } from "../scenes/TourBits";
import TourPanel from "../scenes/TourPanel";
import TourStage from "../scenes/TourStage";
import { estimatedHeight } from "../section-size";

/**
 * "See it up close": one large sheet with the list of features and an animated example
 * of the active one. The interactive panel loads only when the section comes near
 * (TourStage); until then the server draws the same panel as a picture of the first
 * feature, so nothing moves when it arrives. Without JavaScript the features are listed
 * as text.
 */
export default function FeatureTour() {
  const t = landing.motion;
  return (
    <section id={t.id} aria-labelledby={`${t.id}-title`} className="scroll-mt-16 border-t border-border lp-section" style={estimatedHeight([653, 667], 1070, 957)}>
      <div className="lp-pad mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <h2 id={`${t.id}-title`} className="lp-h2 text-center font-semibold tracking-tight" data-reveal="">
          {t.title}
        </h2>
        <div className="mt-8 sm:mt-12">
          <TourStage skeleton={<TourPanel index={0} items={tourItems} copy={tourCopy} stage={<EmptyStage />} />} />
        </div>
        <noscript>
          <ul className="mt-6 space-y-2 text-sm text-muted">
            {TOUR_ORDER.map((id) => (
              <li key={id}>
                <b className="font-semibold text-foreground">{t.scenes[id].lead}.</b> {t.scenes[id].caption}
              </li>
            ))}
          </ul>
        </noscript>
      </div>
    </section>
  );
}
