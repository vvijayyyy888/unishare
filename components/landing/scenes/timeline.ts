"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

/**
 * Plays a timeline in the browser (the feature tour's scenes and the hero's story).
 * A scene is a story of a fixed length (including a short hold on its final frame);
 * moments in it are fractions from 0 to 1. Elements animate with CSS keyframes from
 * scenes.css, started at those moments (timeline().play), and the pointer with the
 * Web Animations API, so no React state changes while a scene runs.
 * useSceneTimeline plays, pauses, replays, or shows a frame as a still, for
 * everything inside the stage. The pure parts are in timeline-core.ts.
 */

import type { Timeline } from "./timeline-core";

export { frozen, stepAt, timeline, type Anim, type Timeline } from "./timeline-core";

/** What every scene component receives: its timeline and the three step labels. */
export interface SceneProps {
  t: Timeline;
  labels: string[];
  /** Called when the visitor uses the scene itself (only Core concepts can be used): autoplay stops and the scene is theirs. */
  onInteract?: () => void;
}

interface Options {
  /** Everything that animates with the scene (the stage and its captions). */
  rootRef: React.RefObject<HTMLElement | null>;
  /** The progress bar on the active feature: the scene's clock runs on it. */
  clockRef: React.RefObject<HTMLElement | null>;
  /** Changes for a new scene or a replay: the scene is mounted afresh. */
  sceneKey: string;
  duration: number;
  /** False while paused (by the visitor, a hover, focus, off-screen or a hidden tab). */
  running: boolean;
  /** Show a frame without playing (reduced motion): the final one, or the one at stillAt. */
  still: boolean;
  /** With still: the moment to show, in ms from the start (default: the end). */
  stillAt?: number;
  /** The clock reached the end. */
  onEnd: () => void;
}

export function useSceneTimeline({ rootRef, clockRef, sceneKey, duration, running, still, stillAt, onEnd }: Options) {
  const clock = useRef<Animation | null>(null);
  const paused = useRef(new Set<Animation>());
  const onEndRef = useRef(onEnd);
  useEffect(() => {
    onEndRef.current = onEnd;
  });

  const all = useCallback(() => [...(rootRef.current?.getAnimations({ subtree: true }) ?? []), ...(clock.current ? [clock.current] : [])], [rootRef]);

  // A new scene or a replay: start its clock, or show its still frame. That waits
  // one animation frame (still before anything is painted), so it also catches
  // animations a freshly mounted scene creates afterwards (React's development mode
  // mounts new components twice).
  useLayoutEffect(() => {
    paused.current.clear();
    if (still) {
      clock.current = null;
      const frame = requestAnimationFrame(() => {
        for (const a of rootRef.current?.getAnimations({ subtree: true }) ?? []) {
          try {
            if (stillAt === undefined) a.finish();
            else {
              a.currentTime = stillAt;
              a.pause();
            }
          } catch {
            a.cancel();
          }
        }
      });
      return () => cancelAnimationFrame(frame);
    }
    const bar = clockRef.current;
    const c = bar ? bar.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration, fill: "forwards", easing: "linear" }) : null;
    if (c) c.onfinish = () => onEndRef.current();
    clock.current = c;
    return () => {
      c?.cancel();
      if (clock.current === c) clock.current = null;
    };
  }, [sceneKey, still, stillAt, duration, rootRef, clockRef]);

  // Pause and resume. Only what was running is paused, and only that is resumed:
  // resuming a finished animation would start it over.
  useEffect(() => {
    if (still) return;
    const frame = requestAnimationFrame(() => {
      if (!running) {
        for (const a of all()) {
          if (a.playState === "running") {
            a.pause();
            paused.current.add(a);
          }
        }
      } else {
        for (const a of paused.current) a.play();
        paused.current.clear();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [running, still, sceneKey, all]);

  /** How far the scene is, 0–1 (read on demand, never stored in state). */
  const progress = useCallback(() => {
    const c = clock.current;
    const t = c?.currentTime;
    return typeof t === "number" ? Math.min(1, t / duration) : still ? 1 : 0;
  }, [duration, still]);

  return { progress };
}
