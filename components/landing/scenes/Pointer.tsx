"use client";

import { useLayoutEffect, useRef } from "react";
import type { Timeline } from "./timeline";

/**
 * Where the pointer goes: [moment (0–1), target, click there?, straight?].
 * The target is an element in the scene, by its data-t name ("search"), aimed at
 * its centre or at a point given as fractions of its size ("search@0.2,0.5"), or
 * a point as [x %, y %] of the canvas. "Straight" makes the move into this point a
 * drag: both axes share one easing (DRAG_EASE), so anything carried with sc-drag
 * and that easing stays under the pointer.
 */
export type Waypoint = [at: number, target: string | [number, number], click?: boolean, straight?: boolean];

/** The easing of drags; carried items use it too. */
export const DRAG_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const EASE_X = DRAG_EASE;
const EASE_Y = "cubic-bezier(0.65, 0, 0.35, 1)";

/** An element's layout position inside the canvas (transforms ignored), as % of the canvas. */
function locate(canvas: HTMLElement, target: string): [number, number] | null {
  const [name, anchor] = target.split("@");
  const el = canvas.querySelector<HTMLElement>(`[data-t="${name}"]`);
  if (!el) return null;
  const [fx, fy] = anchor ? anchor.split(",").map(Number) : [0.5, 0.5];
  let x = 0;
  let y = 0;
  for (let node: HTMLElement | null = el; node && node !== canvas; node = node.offsetParent as HTMLElement | null) {
    x += node.offsetLeft;
    y += node.offsetTop;
  }
  return [((x + el.offsetWidth * fx) / canvas.clientWidth) * 100, ((y + el.offsetHeight * fy) / canvas.clientHeight) * 100];
}

/**
 * An animated pointer that travels through waypoints and clicks. x and y move on
 * separate layers with different easing, so its paths curve; each click presses it
 * briefly and leaves a ripple at its tip. Web Animations, created once per mount
 * (after measuring its targets), so the scene's timeline can pause, replay or
 * finish them with everything else.
 */
export default function Pointer({ t, path }: { t: Timeline; path: Waypoint[] }) {
  const xRef = useRef<HTMLDivElement>(null);
  const yRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<SVGSVGElement>(null);
  const clicks = path.filter((p) => p[2]);

  useLayoutEffect(() => {
    const x = xRef.current;
    const y = yRef.current;
    const cursor = cursorRef.current;
    const canvas = x?.parentElement;
    if (!x || !y || !cursor || !canvas) return;

    const resolved = path.map((p) => {
      const xy = typeof p[1] === "string" ? (locate(canvas, p[1]) ?? [50, 50]) : p[1];
      return { at: p[0], x: xy[0], y: xy[1], straight: !!p[3] };
    });
    const first = resolved[0];
    const last = resolved[resolved.length - 1];
    const points = [{ ...first, at: 0, straight: false }, ...resolved.filter((p) => p.at > 0 && p.at < 1), { ...last, at: 1, straight: false }];
    const axis = (key: "x" | "y", easing: string, unit: "X" | "Y"): Keyframe[] =>
      points.map((p, i) => ({
        offset: p.at,
        transform: `translate${unit}(${p[key]}%)`,
        // A segment's easing belongs to the keyframe that starts it.
        ...(i < points.length - 1 ? { easing: points[i + 1].straight ? DRAG_EASE : easing } : {}),
      }));
    const timing = { duration: t.duration, fill: "both" as const };
    const fadeIn = Math.max(0, first.at - 0.03);
    const animations = [
      x.animate(axis("x", EASE_X, "X"), timing),
      y.animate(axis("y", EASE_Y, "Y"), timing),
      cursor.animate(
        [{ offset: 0, opacity: 0 }, ...(fadeIn > 0 ? [{ offset: fadeIn, opacity: 0 }] : []), { offset: Math.min(first.at + 0.02, 1), opacity: 1 }, { offset: 1, opacity: 1 }],
        timing,
      ),
      ...clicks.map((c) =>
        cursor.animate([{ transform: "scale(1)" }, { transform: "scale(0.8)", offset: 0.4 }, { transform: "scale(1)" }], {
          duration: 260,
          delay: Math.max(0, t.ms(c[0]) - 80),
          easing: "ease-out",
        }),
      ),
    ];
    return () => animations.forEach((a) => a.cancel());
    // A scene's path is fixed; the scene remounts for a replay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={xRef} className="sc-pointer-x" aria-hidden="true">
      <div ref={yRef} className="sc-pointer-y">
        {clicks.map((c) => (
          <span key={c[0]} className="sc-ripple" style={t.play(["sc-ripple", c[0], 650])} />
        ))}
        <svg ref={cursorRef} viewBox="0 0 16 20" className="sc-cursor">
          <path d="M2 1.5v15l4-3.6 2.6 5.6 2.3-1-2.6-5.4H14z" fill="var(--foreground)" stroke="var(--background)" strokeWidth="1.3" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  );
}
