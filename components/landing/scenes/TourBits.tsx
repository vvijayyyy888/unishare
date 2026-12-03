// The scenes' styles, imported here so the server-drawn placeholder stage (EmptyStage, .sc-stage) is
// styled from the first paint and ahead of tour.css (TourPanel.tsx), as it always was; the lazy tour imports them too.
import "./scenes.css";
import { landing, type FeatureId } from "@/lib/landing";
import AppFrame from "../AppFrame";

// The pieces of "See it up close" that the server and the lazy-loaded tour share:
// the features in their order, the text the panel shows, and the empty stage. Plain
// module (no "use client"), so the server page can read it without pulling the page's
// text into the browser's first download: the panel (TourPanel.tsx) gets its text as props.

const t = landing.motion;

export const TOUR_ORDER = Object.keys(t.scenes) as FeatureId[];

export interface TourItem {
  id: FeatureId;
  name: string;
  lead: string;
  caption: string;
}

export const tourItems: TourItem[] = TOUR_ORDER.map((id) => ({ id, name: t.scenes[id].name, lead: t.scenes[id].lead, caption: t.scenes[id].caption }));

/** Names of the panel's controls (for screen readers). */
export const tourCopy = { tablist: t.tablistLabel, previous: t.previous, next: t.next, play: t.play, pause: t.pause, replay: t.replay };
export type TourCopy = typeof tourCopy;

/** The stage's window, before a scene is in it: the same size, so nothing moves when the tour loads. */
export function EmptyStage() {
  return (
    <div className="sc-stage">
      <AppFrame address={t.scenes.browse.address}>
        <div className="aspect-[16/11] bg-background" />
      </AppFrame>
    </div>
  );
}
