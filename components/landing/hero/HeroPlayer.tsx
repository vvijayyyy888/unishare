"use client";

import dynamic from "next/dynamic";
import { startTransition, useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { HeroStory } from "@/lib/landing";
import AppFrame from "../AppFrame";
import Icon from "../Icon";

// The animation itself: its own chunk, fetched once the page is idle.
const StoryLive = dynamic(() => import("./StoryLive"), { ssr: false, loading: () => null });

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
 * The hero's stage and its controls. The server draws the stage's first frame (and,
 * with reduced motion, a still of the last chapter), passed in as `frames`; once the
 * page is idle the animation (StoryLive) loads and takes over. It plays the three
 * chapters on a loop and pauses while the pointer is over the stage, when it's
 * off-screen and when the tab is hidden. Chapter buttons jump to a chapter; with
 * the stage focused, Space pauses or plays and the arrow keys change the chapter.
 * With reduced motion nothing plays by itself: Replay plays the story once.
 */
export default function HeroPlayer({ story, frames }: { story: HeroStory; frames: React.ReactNode }) {
  const reduced = useReducedMotion();
  const count = story.chapters.length;
  const last = count - 1;

  const [load, setLoad] = useState(false);
  const [live, setLive] = useState(false);
  const [touched, setTouched] = useState(false);
  const [picked, setPicked] = useState(0);
  const [run, setRun] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [replaying, setReplaying] = useState(false);
  const [fadeIn, setFadeIn] = useState(false);
  const [hover, setHover] = useState(false);
  const [inView, setInView] = useState(true);
  const [hidden, setHidden] = useState(false);
  const [announce, setAnnounce] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const fills = useRef<(HTMLElement | null)[]>([]);
  // Stable ref callbacks, so React never detaches a fill while a chapter starts.
  const fillRefs = useMemo(() => story.chapters.map((_, i) => (el: HTMLElement | null) => void (fills.current[i] = el)), [story.chapters]);
  const altId = useId();

  // With reduced motion the stage starts on the last chapter's still.
  const chapter = reduced && !touched ? last : picked;
  const still = reduced && !replaying;
  const running = (reduced ? replaying : playing) && !hover && inView && !hidden;

  // Load the animation once the page is idle (never with reduced motion: then it
  // loads when the visitor asks for it). As a transition, so React renders it in
  // short slices that never hold up the page.
  useEffect(() => {
    if (reduced || load) return;
    let idle = 0;
    let timer = 0;
    const begin = () => startTransition(() => setLoad(true));
    const start = () => {
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(begin, { timeout: 4000 });
      else timer = window.setTimeout(begin, 1500);
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      window.removeEventListener("load", start);
      if (idle) window.cancelIdleCallback(idle);
      if (timer) window.clearTimeout(timer);
    };
  }, [reduced, load]);

  // Off-screen and hidden-tab pauses.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.15 });
    observer.observe(el);
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const go = (next: number, fromUser: boolean) => {
    setPicked((next + count) % count);
    setTouched(true);
    setRun((r) => r + 1);
    setFadeIn(false);
    setReplaying(false);
    setLoad(true);
    if (fromUser) setAnnounce(true);
  };
  const replay = () => {
    setPicked(0);
    setTouched(true);
    setRun((r) => r + 1);
    setFadeIn(false);
    setLoad(true);
    setAnnounce(true);
    if (reduced) setReplaying(true);
    else setPlaying(true);
  };
  const togglePlay = () => {
    if (reduced) replay();
    else setPlaying((p) => !p);
  };
  // A chapter's clock ran out: the next chapter, or (playing once) back to the still.
  const onEnd = () => {
    if (reduced) {
      if (chapter < last) setPicked(chapter + 1);
      else setReplaying(false);
      setRun((r) => r + 1);
      return;
    }
    const next = (chapter + 1) % count;
    setPicked(next);
    setTouched(true);
    setFadeIn(next === 0);
    setRun((r) => r + 1);
  };
  const onReady = useCallback(() => startTransition(() => setLive(true)), []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === " ") togglePlay();
    else if (e.key === "ArrowRight") go(chapter + 1, true);
    else if (e.key === "ArrowLeft") go(chapter - 1, true);
    else return;
    e.preventDefault();
  };

  const name = (i: number) => story.chapterButton.replace("{n}", String(i + 1)).replace("{name}", story.chapters[i].name);
  const control = "grid h-8 w-8 place-items-center rounded-full border border-border bg-card transition-colors hover:bg-subtle";

  return (
    <div ref={rootRef} data-hero-stage="" data-chapter={chapter + 1} data-live={live ? "" : undefined}>
      <div
        role="region"
        aria-label={story.label}
        aria-describedby={altId}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
        onPointerLeave={() => setHover(false)}
        className="rounded-2xl outline-offset-4 focus-visible:outline-2 focus-visible:outline-foreground"
      >
        <AppFrame address={story.address}>
          <div className="sc-stage">
            {/* A picture: inert (no focus, no clicks, hidden from screen readers), described by the text below. */}
            <div className="hs-box" aria-hidden="true" inert>
              {!live && <div className="hs-layer">{frames}</div>}
              {load && (
                <StoryLive
                  story={story}
                  chapter={chapter}
                  run={run}
                  running={running}
                  still={still}
                  loop={!reduced}
                  fadeIn={fadeIn}
                  fills={fills}
                  onEnd={onEnd}
                  onReady={onReady}
                />
              )}
            </div>
          </div>
        </AppFrame>
      </div>

      <div className="mt-3 flex items-center justify-between gap-3">
        <div className="flex items-center">
          {story.chapters.map((c, i) => {
            const full = i < chapter || (i === chapter && still);
            return (
              <button
                key={c.name}
                type="button"
                onClick={() => go(i, true)}
                aria-label={name(i)}
                aria-current={i === chapter ? "step" : undefined}
                className="grid h-8 w-10 place-items-center rounded-full outline-offset-0 focus-visible:outline-2 focus-visible:outline-foreground"
              >
                <span className="relative block h-1.5 w-7 overflow-hidden rounded-full bg-border">
                  <span ref={fillRefs[i]} className="absolute inset-0 origin-left rounded-full bg-foreground" style={{ transform: `scaleX(${full ? 1 : 0})` }} />
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1.5">
          {!reduced && (
            <button type="button" onClick={togglePlay} className={control} aria-label={playing ? story.pause : story.play} aria-pressed={!playing}>
              <Icon name={playing ? "pause" : "play"} className="h-3.5 w-3.5" />
            </button>
          )}
          <button type="button" onClick={replay} className={control} aria-label={story.replay}>
            <Icon name="replay" className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* The caption of the current chapter. All are laid out in one spot, so the
          space they take never changes. */}
      <div className="mt-1 grid text-sm leading-relaxed" aria-hidden="true">
        {story.chapters.map((c, i) => (
          <p key={c.name} className={`[grid-area:1/1] ${i === chapter ? "" : "invisible"}`}>
            <span className="font-semibold">
              {i + 1}. {c.name}.
            </span>{" "}
            <span className="text-muted">{c.caption}</span>
          </p>
        ))}
      </div>
      {/* For screen readers: announced when the visitor changes the chapter, not while it plays by itself. */}
      <p className="sr-only" aria-live={announce ? "polite" : "off"}>
        {story.chapters[chapter].name}: {story.chapters[chapter].caption}
      </p>
      <ul id={altId} className="sr-only">
        {story.bullets.map((b) => (
          <li key={b}>{b}</li>
        ))}
      </ul>
    </div>
  );
}
