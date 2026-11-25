"use client";

import { useEffect, useMemo, useRef } from "react";
import type { HeroStory } from "@/lib/landing";
import Pointer from "../scenes/Pointer";
import { useSceneTimeline } from "../scenes/timeline";
import { CHAPTERS, chapterTimeline } from "./story";

/**
 * The hero's story, playing (loaded by HeroPlayer once the page is idle). Only the
 * current chapter is mounted; the shared timeline runs it, its clock fills the
 * chapter's button under the stage, and the pointer moves through it. With `still`
 * it shows a frame instead: the end of chapters 1 and 2, or the moment `stillAt`
 * (from the text) of the last one, without the pointer.
 */
export default function StoryLive({
  story,
  chapter,
  run,
  running,
  still,
  loop,
  fadeIn,
  fills,
  onEnd,
  onReady,
}: {
  story: HeroStory;
  chapter: number;
  /** Changes to start the chapter over. */
  run: number;
  running: boolean;
  still: boolean;
  /** The story plays on and on (not just once): the last chapter fades out at its end. */
  loop: boolean;
  fadeIn: boolean;
  /** The fill of each chapter's button: the current one is the clock. */
  fills: React.RefObject<(HTMLElement | null)[]>;
  onEnd: () => void;
  onReady: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const t = useMemo(() => chapterTimeline(story, chapter), [story, chapter]);
  const clockRef = useMemo(
    () => ({
      get current() {
        return fills.current[chapter] ?? null;
      },
    }),
    [fills, chapter],
  );
  const last = chapter === CHAPTERS.length - 1;

  useSceneTimeline({
    rootRef,
    clockRef,
    sceneKey: `${chapter}-${run}`,
    duration: t.duration,
    running,
    still,
    stillAt: last ? story.stillAt : undefined,
    onEnd,
  });

  useEffect(() => onReady(), [onReady]);

  const { Component, path } = CHAPTERS[chapter];
  return (
    <div ref={rootRef} className="hs-layer">
      <Component key={`${chapter}-${run}`} t={t} story={story} fadeIn={fadeIn} loop={loop} overlay={still ? null : <Pointer t={t} path={path} />} />
    </div>
  );
}
