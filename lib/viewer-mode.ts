// The material viewer's page-viewing modes: the remembered choice (per device, in localStorage)
// and the page arithmetic the modes share. No React here, so it can be tested on its own.

export const VIEW_MODES = ["vertical", "horizontal", "single", "spread"] as const;
export type ViewMode = (typeof VIEW_MODES)[number];

export const VIEW_MODE_KEY = "unishare:viewer-mode";
/** Screens this narrow show one page instead of the two-page spread. */
export const NARROW_QUERY = "(max-width: 767.98px)";

const listeners = new Set<() => void>();
/** The choice made during this visit, so it lasts even when storage is blocked. */
let chosen: ViewMode | null = null;

export function subscribeViewMode(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function readViewMode(): ViewMode {
  if (chosen) return chosen;
  try {
    const saved = localStorage.getItem(VIEW_MODE_KEY);
    if (VIEW_MODES.includes(saved as ViewMode)) return saved as ViewMode;
  } catch {
    // Private mode or storage blocked.
  }
  return "vertical";
}

export function saveViewMode(mode: ViewMode) {
  chosen = mode;
  try {
    localStorage.setItem(VIEW_MODE_KEY, mode);
  } catch {
    // Private mode or storage blocked: the choice lasts for this visit only.
  }
  listeners.forEach((l) => l());
}

export const isPaged = (mode: ViewMode) => mode === "single" || mode === "spread";

export const clampPage = (n: number, count: number) => Math.min(Math.max(1, Math.round(n)), Math.max(1, count));

/** The first page of the two-page spread holding `page` (spreads are 1–2, 3–4, …). */
export const spreadStart = (page: number) => page - ((page - 1) % 2);

/** The pages on screen in a paged mode. */
export function pagesShown(mode: ViewMode, page: number, count: number): number[] {
  if (mode !== "spread") return [page];
  const first = spreadStart(page);
  return first < count ? [first, first + 1] : [first];
}

/** Where Previous (-1) or Next (1) goes, or null at that end. A spread moves by two pages. */
export function stepTarget(mode: ViewMode, page: number, count: number, direction: -1 | 1): number | null {
  const next = mode === "spread" ? spreadStart(page) + 2 * direction : page + direction;
  return next >= 1 && next <= count ? next : null;
}

/** Where a page sits along the scrolling direction, in pixels. */
export interface Span {
  start: number;
  size: number;
}

/**
 * Vertical scrolling: the first page with at least half of itself (or half a screenful) still
 * below the top edge; the last page once scrolled to the very end.
 */
export function currentVertical(spans: Span[], scroll: number, view: number, maxScroll: number): number {
  if (maxScroll > 2 && scroll >= maxScroll - 2) return Math.max(1, spans.length);
  const i = spans.findIndex((s) => s.start + s.size > scroll + Math.min(s.size, view) / 2);
  return i < 0 ? Math.max(1, spans.length) : i + 1;
}

/** Horizontal scrolling: the page whose middle is closest to the middle of the pane. */
export function currentHorizontal(spans: Span[], scroll: number, view: number): number {
  const middle = scroll + view / 2;
  let best = 0;
  spans.forEach((s, i) => {
    if (Math.abs(s.start + s.size / 2 - middle) < Math.abs(spans[best].start + spans[best].size / 2 - middle)) best = i;
  });
  return best + 1;
}

/** The first and last page within a screenful of the pane: the ones worth drawing. */
export function pagesNear(spans: Span[], scroll: number, view: number): [number, number] {
  let first = 0;
  let last = 0;
  spans.forEach((s, i) => {
    if (s.start + s.size < scroll - view || s.start > scroll + 2 * view) return;
    first ||= i + 1;
    last = i + 1;
  });
  return first ? [first, last] : [1, 1];
}
