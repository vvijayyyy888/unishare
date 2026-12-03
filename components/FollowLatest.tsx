"use client";

import { useEffect, useRef, useState } from "react";

/** Room left under the newest output when following it. */
const MARGIN = 24;

/**
 * Put at the end of output that grows while it is written (the summary, the quiz), and mount it
 * only while it is written. It keeps that end in view as `version` changes, as long as the reader
 * hasn't scrolled up. Once they scroll up it stops following, and a small "Jump to latest" button
 * (fixed at the bottom of the screen, so nothing on the page moves) takes them back; reaching the
 * end again resumes it. Following jumps without animation.
 */
export default function FollowLatest({ version }: { version: unknown }) {
  const endRef = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const lastY = useRef(0);
  const [away, setAway] = useState(false);

  useEffect(() => {
    const endInView = () => !endRef.current || endRef.current.getBoundingClientRect().top <= window.innerHeight;
    lastY.current = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      // Following only ever scrolls down, so moving up is the reader.
      if (y < lastY.current - 2) following.current = false;
      else if (endInView()) following.current = true;
      lastY.current = y;
      setAway(!following.current && !endInView());
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!following.current || !endRef.current) return;
    const below = endRef.current.getBoundingClientRect().bottom + MARGIN - window.innerHeight;
    if (below > 0) {
      window.scrollBy({ top: below, behavior: "instant" });
      lastY.current = window.scrollY;
    }
  }, [version]);

  function jump() {
    following.current = true;
    setAway(false);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    endRef.current?.scrollIntoView({ block: "end", behavior: reduce ? "instant" : "smooth" });
  }

  return (
    <>
      <div ref={endRef} aria-hidden="true" />
      {away && (
        <button
          type="button"
          onClick={jump}
          className="fixed bottom-5 left-1/2 z-30 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-background px-4 py-2 text-sm font-medium shadow-lg hover:bg-subtle"
        >
          Jump to latest
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 5v14m0 0-5-5m5 5 5-5" />
          </svg>
        </button>
      )}
    </>
  );
}
