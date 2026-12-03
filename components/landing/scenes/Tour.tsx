"use client";

import "./scenes.css";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { landing } from "@/lib/landing";
import { SCENES } from "./registry";
import { timeline, useSceneTimeline } from "./timeline";
import { TOUR_ORDER, tourCopy, tourItems } from "./TourBits";
import TourPanel, { type PanelLive } from "./TourPanel";

const t = landing.motion;

const useMedia = (query: string) =>
  useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );

const COUNT = TOUR_ORDER.length;
const wrap = (i: number) => (i + COUNT) % COUNT;

/**
 * "See it up close", running: the feature list and a stage showing the active feature's
 * animated scene (only that one is mounted). The first feature is active on load. While
 * the section is on screen, the active scene plays once and the next feature takes over.
 * Hovering the sheet, focus inside it, pressing on the stage, swiping the row, a hidden
 * tab and scrolling away all freeze it. Choosing a feature (click, tap, arrow keys, the
 * up and down buttons, the dots) plays that scene from the start and stops autoplay
 * moving on until the visitor presses Play. With reduced motion nothing plays by itself:
 * each scene shows its final frame, and Replay plays it once.
 */
export default function Tour() {
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const wide = useMedia("(min-width: 768px)");
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [run, setRun] = useState(0);
  const [replaying, setReplaying] = useState(false);
  const [hover, setHover] = useState(false);
  const [focusIn, setFocusIn] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [swiping, setSwiping] = useState(false);
  const [inView, setInView] = useState(false);
  const [hidden, setHidden] = useState(false);
  /** The visitor used the scene itself (Core concepts): it shows its final frame and is theirs now. */
  const [engaged, setEngaged] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [status, setStatus] = useState("");

  const sheetRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const swipeTick = useRef(0);

  const id = TOUR_ORDER[index];
  const entry = SCENES[id];
  const text = t.scenes[id];
  const tl = useMemo(() => timeline(entry.duration, entry.steps), [entry]);

  // Hovering, focus inside, pressing the stage and swiping freeze autoplay (the scene and its clock).
  // Once the visitor has chosen a feature, autoplay is off: its scene plays from the start, whatever
  // the pointer or focus does, and just doesn't move on.
  const frozenByVisitor = playing && (hover || focusIn || pressed || swiping);
  const running = (reduced ? replaying : true) && !frozenByVisitor && inView && !hidden;
  const still = (reduced && !replaying) || engaged;

  const go = useCallback((next: number, fromUser: boolean) => {
    const i = wrap(next);
    setIndex(i);
    setRun((r) => r + 1);
    setReplaying(false);
    setEngaged(false);
    if (fromUser) {
      setPlaying(false);
      setAnnounce(`${t.scenes[TOUR_ORDER[i]].name}. ${t.scenes[TOUR_ORDER[i]].lead}. ${t.scenes[TOUR_ORDER[i]].caption}`);
      setStatus(t.autoplayOff);
    }
  }, []);

  const { progress } = useSceneTimeline({
    rootRef: stageRef,
    clockRef,
    sceneKey: `${id}-${run}`,
    duration: entry.duration,
    running,
    still,
    onEnd: () => {
      if (reduced) setReplaying(false);
      else if (playing) go(index + 1, false);
    },
  });

  // Scrolled away and hidden-tab pauses.
  useEffect(() => {
    const el = sheetRef.current;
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

  // Phones: the active pill is always in view (centred), also while autoplay moves on.
  useEffect(() => {
    const row = rowRef.current;
    const tab = tabRefs.current[index];
    if (wide || !row || !tab || row.scrollWidth <= row.clientWidth) return;
    row.scrollTo({ left: tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2, behavior: reduced ? "auto" : "smooth" });
  }, [index, wide, reduced]);

  const releaseSwipe = () => {
    const tick = ++swipeTick.current;
    window.setTimeout(() => swipeTick.current === tick && setSwiping(false), 900);
  };

  const select = (i: number) => go(i, true);
  const focusTab = (i: number) => {
    const next = wrap(i);
    go(next, true);
    tabRefs.current[next]?.focus();
  };

  const toggle = () => {
    if (playing) {
      setPlaying(false);
      setStatus(t.autoplayOff);
    } else {
      // Pressing Play means "go on", whatever the pointer or focus is doing right now.
      setPlaying(true);
      setHover(false);
      setFocusIn(false);
      setStatus(t.autoplayOn);
      // The scene already played to its end while autoplay was off: move on now.
      if (progress() >= 1) go(index + 1, false);
    }
  };
  const replay = () => {
    setRun((r) => r + 1);
    setEngaged(false);
    setReplaying(true);
  };
  const interact = useCallback(() => {
    setEngaged(true);
    setPlaying(false);
    setStatus(t.autoplayOff);
  }, []);

  // Arrow keys follow the list's direction: Up and Down in the column, Left and Right in the row.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const [prev, next] = wide ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
    if (e.key === next) focusTab(index + 1);
    else if (e.key === prev) focusTab(index - 1);
    else if (e.key === "Home") focusTab(0);
    else if (e.key === "End") focusTab(COUNT - 1);
    else return;
    e.preventDefault();
  };

  const live: PanelLive = {
    wide,
    reduced,
    playing,
    clock: !still,
    clockRef,
    rowRef,
    tabRef: (i, el) => void (tabRefs.current[i] = el),
    onSelect: select,
    onPrev: () => focusTab(index - 1),
    onNext: () => focusTab(index + 1),
    onToggle: toggle,
    onReplay: replay,
    onKeyDown,
    announce,
    status,
  };

  const Scene = entry.Component;
  return (
    <TourPanel
      index={index}
      items={tourItems}
      copy={tourCopy}
      live={live}
      sheetProps={{
        ref: sheetRef,
        onPointerEnter: (e) => e.pointerType === "mouse" && setHover(true),
        onPointerLeave: () => setHover(false),
        // Keyboard focus inside the sheet freezes autoplay; a tap or click that merely leaves focus on a button doesn't.
        onFocus: (e) => {
          if ((e.target as HTMLElement).matches(":focus-visible")) setFocusIn(true);
        },
        onBlur: (e) => {
          if (!sheetRef.current?.contains(e.relatedTarget as Node | null)) setFocusIn(false);
        },
        // Swiping the row: frozen until the finger lifts and the row has settled. A new touch cancels a pending release.
        onTouchStart: (e) => {
          swipeTick.current++;
          if (rowRef.current?.contains(e.target as Node)) setSwiping(true);
        },
        onTouchEnd: releaseSwipe,
        onTouchCancel: releaseSwipe,
        // Pressing on the stage: frozen while the pointer is down.
        onPointerDown: (e) => {
          if (!(e.target as HTMLElement).closest("#tour-panel")) return;
          setPressed(true);
          const release = () => setPressed(false);
          window.addEventListener("pointerup", release, { once: true });
          window.addEventListener("pointercancel", release, { once: true });
        },
      }}
      stage={
        // Everything in here runs on the scene's timeline.
        <div ref={stageRef}>
          {/* Only Core concepts can be used, so only it is exposed to screen readers; the others are pictures. */}
          <div key={`${id}-${run}`} className="sc-stage tour-fade" aria-hidden={id === "concepts" ? undefined : true}>
            <Scene t={tl} labels={text.labels} onInteract={interact} />
          </div>
        </div>
      }
    />
  );
}
