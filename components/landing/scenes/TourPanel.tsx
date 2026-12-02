"use client";

import "./tour.css";
import Icon from "../Icon";
import type { TourCopy, TourItem } from "./TourBits";

/** What the interactive tour hands to the panel. Without it (the placeholder) the panel is only a picture. */
export interface PanelLive {
  /** The wide layout (list on the left, Up and Down keys) or the phone layout (row, Left and Right keys). */
  wide: boolean;
  /** Reduced motion: no autoplay, so Replay takes the place of Play and Pause. */
  reduced: boolean;
  /** Autoplay is on (not paused by the visitor). */
  playing: boolean;
  /** Show the clock line on the active feature (not for still frames). */
  clock: boolean;
  clockRef: React.Ref<HTMLSpanElement>;
  rowRef: React.Ref<HTMLDivElement>;
  tabRef: (i: number, el: HTMLButtonElement | null) => void;
  onSelect: (i: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onToggle: () => void;
  onReplay: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  /** Spoken, politely, when the visitor (not autoplay) changes the feature. */
  announce: string;
  /** Spoken when autoplay is turned on or off. */
  status: string;
}

/** The circled plus; the vertical stroke fades out on the active feature, leaving a minus (tour.css). */
function PlusMinus() {
  return (
    <svg className="tour-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" />
      <path d="M8 12h8" />
      <path className="tour-v" d="M12 8v8" />
    </svg>
  );
}

function ToggleButton({ live, copy }: { live: PanelLive; copy: TourCopy }) {
  const label = live.reduced ? copy.replay : live.playing ? copy.pause : copy.play;
  return (
    <button type="button" onClick={live.reduced ? live.onReplay : live.onToggle} className="tour-round" data-small="" aria-label={label}>
      <Icon name={live.reduced ? "replay" : live.playing ? "pause" : "play"} className="h-4 w-4" />
    </button>
  );
}

/**
 * The whole "See it up close" panel: one sheet with the feature list and the stage.
 * One markup for every width (tour.css lays it out), shared by the placeholder the
 * server draws (no `live`: inert, a picture of the first feature) and the interactive
 * tour. Only the active feature's caption is visible; the list is a tablist and the
 * stage its tabpanel. The text comes in as props (TourBits.tsx).
 */
export default function TourPanel({
  index,
  items,
  copy,
  stage,
  live,
  sheetProps,
}: {
  index: number;
  items: TourItem[];
  copy: TourCopy;
  stage: React.ReactNode;
  live?: PanelLive;
  sheetProps?: React.HTMLAttributes<HTMLDivElement> & { ref?: React.Ref<HTMLDivElement> };
}) {
  const active = items[index].id;
  const inert = !live;
  return (
    <div className="tour-sheet" {...(inert ? { inert: true, "aria-hidden": true } : {})} {...sheetProps}>
      <div className="tour-grid">
        <div className="tour-left">
          <div className="tour-buttons">
            <button type="button" onClick={live?.onPrev} className="tour-round" aria-label={copy.previous}>
              <Icon name="chevron" className="h-[1.1rem] w-[1.1rem] rotate-180" />
            </button>
            <button type="button" onClick={live?.onNext} className="tour-round" aria-label={copy.next}>
              <Icon name="chevron" className="h-[1.1rem] w-[1.1rem]" />
            </button>
            {live ? <ToggleButton live={live} copy={copy} /> : <span className="tour-round" data-small="" />}
          </div>

          <div className="tour-list">
            <div ref={live?.rowRef} role="tablist" aria-label={copy.tablist} aria-orientation={live?.wide === false ? "horizontal" : "vertical"} className="tour-tabs" onKeyDown={live?.onKeyDown}>
              {items.map((text, i) => {
                const on = i === index;
                const id = text.id;
                return (
                  <div key={id} role="presentation" className="tour-item">
                    <button
                      ref={(el) => live?.tabRef(i, el)}
                      type="button"
                      role="tab"
                      id={`tour-tab-${id}`}
                      aria-selected={on}
                      aria-controls="tour-panel"
                      tabIndex={on ? 0 : -1}
                      onClick={() => live?.onSelect(i)}
                      className="tour-tab"
                    >
                      <PlusMinus />
                      {text.name}
                      {on && live?.clock && <span ref={live.clockRef} aria-hidden="true" className="tour-clock" />}
                    </button>
                    <div className="tour-cap" {...(on ? { "data-open": "" } : {})}>
                      <div className="tour-cap-inner">
                        <p className="tour-cap-text" id={`tour-cap-${id}`}>
                          <b>{text.lead}.</b> {text.caption}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {/* Not shown, not read: it only holds the list's height steady (rows plus the longest caption). */}
            <div className="tour-ghost" aria-hidden="true">
              <div className="tour-ghost-rows" />
              <div className="tour-ghost-captions">
                {items.map((item) => (
                  <div key={item.id} className="tour-cap-inner">
                    <p className="tour-cap-text">
                      <b>{item.lead}.</b> {item.caption}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="tour-stagecol">
          <div id="tour-panel" role="tabpanel" aria-labelledby={`tour-tab-${active}`} aria-describedby={live ? (live.wide ? `tour-cap-${active}` : `tour-pcap-${active}`) : undefined} tabIndex={0} className="rounded-2xl" data-feature={active}>
            {stage}
          </div>
        </div>

        {/* Phones: the active caption, in full-size text (all are laid out in one spot, so the room never changes). */}
        <div className="tour-phone-caption">
          {items.map((item, i) => (
            <p key={item.id} id={`tour-pcap-${item.id}`} {...(i === index ? { "data-open": "" } : {})}>
              <b>{item.lead}.</b> {item.caption}
            </p>
          ))}
        </div>

        {/* Phones: one dot per feature (the active one stretched), and Play or Pause. */}
        <div className="tour-dots">
          <div className="tour-dotrow">
            {items.map((item, i) => (
              <button key={item.id} type="button" onClick={() => live?.onSelect(i)} className="tour-dot" aria-label={item.name} aria-current={i === index ? "true" : undefined}>
                <i />
              </button>
            ))}
          </div>
          {live ? <ToggleButton live={live} copy={copy} /> : <span className="tour-round" />}
        </div>
      </div>

      {live && (
        <>
          {/* For screen readers: the active feature, announced only when the visitor changes it, and the autoplay state. */}
          <p className="sr-only" aria-live="polite">
            {live.announce}
          </p>
          <p className="sr-only" role="status">
            {live.status}
          </p>
        </>
      )}
    </div>
  );
}
