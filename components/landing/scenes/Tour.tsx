"use client";

import "./scenes.css";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { landing } from "@/lib/landing";
import Icon from "../Icon";
import { SCENES } from "./registry";
import { timeline, useSceneTimeline, type Anim } from "./timeline";
import { captionClass, TabFace, TOUR_ORDER, TourShell, tabClass, tabsClass } from "./TourShell";

const t = landing.motion;

const motionQuery = "(prefers-reduced-motion: reduce)";
const subscribeMotion = (onChange: () => void) => {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
};
const useReducedMotion = () =>
  useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia(motionQuery).matches,
    () => false,
  );

/**
 * The feature tour: a stage with one animated scene per feature (only the active
 * one is mounted) and the list of features. It plays through the features one by
 * one, with a progress bar on the active one; it pauses while the pointer is over
 * the stage, when it's off-screen and when the tab is hidden. Keyboard focus coming
 * into the tour stops it (as carousels should); Space or Play starts it again. Arrow
 * keys change the feature.
 * With reduced motion nothing plays by itself: each scene shows its final frame,
 * and Replay plays it once.
 */
export default function Tour() {
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [run, setRun] = useState(0);
  const [replaying, setReplaying] = useState(false);
  const [hover, setHover] = useState(false);
  const [inView, setInView] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [announce, setAnnounce] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const id = TOUR_ORDER[index];
  const scene = SCENES[id];
  const text = t.scenes[id];
  const tl = useMemo(() => timeline(scene.duration, scene.steps), [scene]);

  const running = (reduced ? replaying : playing) && !hover && inView && !hidden;
  const still = reduced && !replaying;

  const go = useCallback((next: number, fromUser: boolean) => {
    setIndex((next + TOUR_ORDER.length) % TOUR_ORDER.length);
    setRun((r) => r + 1);
    setReplaying(false);
    if (fromUser) setAnnounce(true);
  }, []);

  useSceneTimeline({
    rootRef: stageRef,
    clockRef,
    sceneKey: `${id}-${run}`,
    duration: scene.duration,
    running,
    still,
    onEnd: () => {
      if (reduced) setReplaying(false);
      else go(index + 1, false);
    },
  });

  // Off-screen and hidden-tab pauses.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.2 });
    observer.observe(el);
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const replay = () => {
    setRun((r) => r + 1);
    if (reduced) setReplaying(true);
    setAnnounce(true);
  };
  const togglePlay = () => {
    if (reduced) replay();
    else setPlaying((p) => !p);
  };

  const focusTab = (i: number) => {
    const next = (i + TOUR_ORDER.length) % TOUR_ORDER.length;
    go(next, true);
    tabRefs.current[next]?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") focusTab(index + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") focusTab(index - 1);
    else if (e.key === "Home") focusTab(0);
    else if (e.key === "End") focusTab(TOUR_ORDER.length - 1);
    else if (e.key === " ") togglePlay();
    else return;
    e.preventDefault();
  };

  // Keyboard focus arriving from outside stops the tour (a click doesn't: it isn't :focus-visible).
  const onFocus = (e: React.FocusEvent) => {
    const fromOutside = !rootRef.current?.contains(e.relatedTarget as Node | null);
    if (fromOutside && (e.target as HTMLElement).matches(":focus-visible")) setPlaying(false);
  };
  // Space on a tab mustn't also click it (that happens on key up).
  const onKeyUp = (e: React.KeyboardEvent) => {
    if (e.key === " ") e.preventDefault();
  };

  const Scene = scene.Component;
  const showPlay = !reduced;
  const controlClass = "grid h-10 w-10 place-items-center rounded-full border border-border bg-card transition-colors hover:bg-subtle";

  return (
    <div ref={rootRef} onFocus={onFocus}>
      <TourShell
        tabs={
          <div role="tablist" aria-label={t.tablistLabel} className={tabsClass} onKeyDown={onKeyDown} onKeyUp={onKeyUp}>
            {TOUR_ORDER.map((tabId, i) => {
              const active = i === index;
              return (
                <button
                  key={tabId}
                  ref={(el) => {
                    tabRefs.current[i] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`tour-tab-${tabId}`}
                  aria-selected={active}
                  aria-controls="tour-panel"
                  tabIndex={active ? 0 : -1}
                  onClick={() => go(i, true)}
                  className={`${tabClass} ${active ? "border-border bg-card" : "border-transparent hover:bg-subtle"}`}
                >
                  <TabFace id={tabId} active={active} />
                  {active && !still && (
                    <span ref={clockRef} aria-hidden="true" className="absolute inset-x-3 bottom-0 h-0.5 origin-left scale-x-0 rounded-full bg-foreground" />
                  )}
                </button>
              );
            })}
          </div>
        }
        stage={
          <div
            id="tour-panel"
            role="tabpanel"
            aria-labelledby={`tour-tab-${id}`}
            tabIndex={0}
            onKeyDown={onKeyDown}
            onKeyUp={onKeyUp}
            onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
            onPointerLeave={() => setHover(false)}
            className="rounded-2xl"
          >
            {/* Everything in here runs on the scene's timeline: the scene and its captions. */}
            <div ref={stageRef}>
              <div className="sc-stage" aria-hidden="true">
                <Scene key={`${id}-${run}`} t={tl} labels={text.steps.map((s) => s.label)} />
              </div>
              <div className={`sc-captions ${captionClass}`} aria-hidden="true">
                {text.steps.map((step, i) => {
                  const next = tl.steps[i + 1];
                  const anims: Anim[] = [i === 0 ? ["sc-in", 0, 1] : ["sc-in", tl.steps[i], 300]];
                  if (next !== undefined) anims.push(["sc-out", next, 200]);
                  const last = i === text.steps.length - 1;
                  return (
                    <p key={`${id}-${run}-${i}`} style={still ? (last ? undefined : { opacity: 0 }) : tl.play(...anims)}>
                      <span className="font-semibold">{text.name}.</span> <span className="text-muted">{step.caption}</span>
                    </p>
                  );
                })}
              </div>
            </div>
            {/* For screen readers: announced when the visitor changes the feature, not while it plays by itself. */}
            <p className="sr-only" aria-live={announce ? "polite" : "off"}>
              {text.name}: {text.bullets.join(" ")}
            </p>
          </div>
        }
        controls={
          <>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => focusTab(index - 1)} className={controlClass} aria-label={t.previous}>
                <Icon name="prev" className="h-4 w-4" />
              </button>
              {showPlay && (
                <button type="button" onClick={togglePlay} className={controlClass} aria-label={playing ? t.pause : t.play} aria-pressed={!playing}>
                  <Icon name={playing ? "pause" : "play"} className="h-4 w-4" />
                </button>
              )}
              <button type="button" onClick={() => focusTab(index + 1)} className={controlClass} aria-label={t.next}>
                <Icon name="next" className="h-4 w-4" />
              </button>
              <button type="button" onClick={replay} className={controlClass} aria-label={t.replay}>
                <Icon name="replay" className="h-4 w-4" />
              </button>
            </div>
            <span className="text-xs text-muted" aria-hidden="true">
              {index + 1} / {TOUR_ORDER.length}
            </span>
          </>
        }
      />
    </div>
  );
}
