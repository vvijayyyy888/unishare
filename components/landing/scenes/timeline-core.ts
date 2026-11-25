// The shared timeline of the landing page's animations (the feature tour's scenes and
// the hero's story): the pure parts, usable while rendering on the server too. The
// hook that plays a timeline in the browser is in timeline.ts.

/** [keyframes name, start (0–1), length in ms, easing]. */
export type Anim = [name: string, at: number, ms?: number, easing?: string];

export interface Timeline {
  /** The scene's length in ms, hold included. */
  duration: number;
  /** Where each step starts (0–1). */
  steps: readonly number[];
  /** ms from the start for a moment (0–1). */
  ms: (at: number) => number;
  /**
   * Inline style for one or more keyframe animations. The first fills both ways
   * (its starting look shows until it begins); later ones only fill forwards, so
   * they don't override the first before their turn.
   */
  play: (...anims: Anim[]) => React.CSSProperties;
  /**
   * Whether something on screen from `from` until `to` (0–1) is there: always while
   * playing; in a frozen frame only at its moment, so a still frame leaves out what
   * isn't visible yet (or any more).
   */
  shows: (from: number, to?: number) => boolean;
}

export function timeline(duration: number, steps: readonly number[]): Timeline {
  const ms = (at: number) => Math.round(at * duration);
  return {
    duration,
    steps,
    ms,
    play: (...anims) => ({
      animationName: anims.map((a) => a[0]).join(", "),
      animationDelay: anims.map((a) => `${ms(a[1])}ms`).join(", "),
      animationDuration: anims.map((a) => `${a[2] ?? 500}ms`).join(", "),
      animationTimingFunction: anims.map((a) => a[3] ?? "var(--sc-ease)").join(", "),
      animationFillMode: anims.map((_, i) => (i === 0 ? "both" : "forwards")).join(", "),
    }),
    shows: () => true,
  };
}

/**
 * The same timeline frozen at one moment (0–1), for still frames drawn on the server:
 * every animation is paused at that moment (a negative delay moves it there), so the
 * frame looks right with no JavaScript at all.
 */
export function frozen(tl: Timeline, at: number): Timeline {
  const now = tl.ms(at);
  return {
    ...tl,
    play: (...anims) => ({
      ...tl.play(...anims),
      animationDelay: anims.map((a) => `${tl.ms(a[1]) - now}ms`).join(", "),
      animationPlayState: anims.map(() => "paused").join(", "),
    }),
    shows: (from, to) => at >= from && (to === undefined || at < to),
  };
}

/** The step a moment falls in. */
export const stepAt = (steps: readonly number[], at: number) => steps.reduce((found, start, i) => (at >= start ? i : found), 0);
