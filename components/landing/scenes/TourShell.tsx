import { landing, type FeatureId } from "@/lib/landing";
import AppFrame from "../AppFrame";
import Icon, { type IconName } from "../Icon";

export const TOUR_ORDER = Object.keys(landing.motion.scenes) as FeatureId[];

/**
 * The tour's layout, shared by the placeholder and the interactive tour so they
 * take exactly the same space (no layout shift when the tour loads). Phones: the
 * feature row above the stage. Desktop: the stage left, the feature list right.
 */
export function TourShell({ tabs, stage, controls }: { tabs: React.ReactNode; stage: React.ReactNode; controls: React.ReactNode }) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-8">
      <div className="min-w-0 lg:order-2">{tabs}</div>
      <div className="min-w-0 lg:order-1">
        {stage}
        <div className="mt-3 flex min-h-10 flex-wrap items-center justify-between gap-3">{controls}</div>
      </div>
    </div>
  );
}

/** The caption under the stage: its room is reserved, so changing captions never shifts the page. */
export const captionClass = "mt-3 min-h-[3.25rem] text-sm leading-relaxed";

export const tabsClass = "-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0";
export const tabClass =
  "relative flex shrink-0 snap-start items-center gap-2.5 overflow-hidden rounded-full border px-3.5 py-2 text-left text-sm transition-colors lg:rounded-2xl lg:px-3 lg:py-2.5";

/** One feature in the list: icon, name and (on wide screens) a one-line caption. */
export function TabFace({ id, active }: { id: FeatureId; active: boolean }) {
  const scene = landing.motion.scenes[id];
  return (
    <>
      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border ${active ? "border-foreground bg-primary text-on-primary" : "border-border bg-background"}`}>
        <Icon name={id as IconName} className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block whitespace-nowrap font-semibold">{scene.name}</span>
        <span className="hidden truncate text-xs text-muted lg:block">{scene.caption}</span>
      </span>
    </>
  );
}

/** The stage's window, before a scene is in it. */
export function EmptyStage() {
  return (
    <div className="sc-stage">
      <AppFrame address={landing.motion.scenes.browse.address}>
        <div className="aspect-[16/11] bg-background" />
      </AppFrame>
    </div>
  );
}

/** What shows until the tour's code arrives: the same layout, not interactive yet. */
export function TourSkeleton() {
  const t = landing.motion;
  return (
    <TourShell
      tabs={
        <div className={tabsClass} aria-hidden="true">
          {TOUR_ORDER.map((id, i) => (
            <span key={id} className={`${tabClass} ${i === 0 ? "border-border bg-card" : "border-transparent"}`}>
              <TabFace id={id} active={i === 0} />
            </span>
          ))}
        </div>
      }
      stage={
        <>
          <EmptyStage />
          <div className={captionClass} />
        </>
      }
      controls={<span className="text-sm text-muted">{t.loading}</span>}
    />
  );
}
