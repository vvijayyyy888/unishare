"use client";

import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  clampPage,
  currentHorizontal,
  currentVertical,
  isPaged,
  NARROW_QUERY,
  pagesNear,
  pagesShown,
  readViewMode,
  saveViewMode,
  stepTarget,
  subscribeViewMode,
  type Span,
  type ViewMode,
} from "@/lib/viewer-mode";
import ViewModeSwitch from "./ViewModeSwitch";

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
/** Space between pages, in pixels. */
const GAP = 8;
const NO_MARGIN = { x: 0, y: 0 };

export interface PageSize {
  width: number;
  height: number;
}
/** How large to draw a page: its box in pixels and the scale from its own size. */
export interface PageBox extends PageSize {
  scale: number;
}

function subscribeNarrow(onChange: () => void) {
  const query = window.matchMedia(NARROW_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
const isNarrow = () => window.matchMedia(NARROW_QUERY).matches;

/**
 * The pages of a PDF or of an image material, with page navigation, zoom and four ways of viewing:
 * vertical scroll, horizontal scroll, single page and two-page spread. The current page belongs to
 * the caller. Only pages on screen or close to it are drawn.
 */
export default function PageViewer({
  name,
  count,
  page,
  onPageChange,
  sizeOf,
  layoutKey,
  renderPage,
  renderBelow,
  margin = NO_MARGIN,
  maxFit = Infinity,
  background = "bg-subtle",
  aside,
  busy = false,
  message,
}: {
  name: string;
  /** 0 until the pages are known. */
  count: number;
  page: number;
  onPageChange: (page: number) => void;
  /** A page's own size (PDF units or image pixels), or an estimate until it's known. */
  sizeOf: (page: number) => PageSize;
  /** Changes whenever a page's size becomes known. */
  layoutKey: unknown;
  renderPage: (page: number, box: PageBox) => React.ReactNode;
  /** Content that belongs under a page (an image's text). */
  renderBelow?: (page: number) => React.ReactNode;
  margin?: { x: number; y: number };
  /** The largest scale "Fit" may use (1: never enlarge). */
  maxFit?: number;
  background?: string;
  /** Beside the pages (thumbnails). */
  aside?: React.ReactNode;
  busy?: boolean;
  /** Shown instead of the pages (an error). */
  message?: React.ReactNode;
}) {
  const saved = useSyncExternalStore(subscribeViewMode, readViewMode, (): ViewMode => "vertical");
  const narrow = useSyncExternalStore(subscribeNarrow, isNarrow, () => false);
  const mode: ViewMode = saved === "spread" && narrow ? "single" : saved;
  const paged = isPaged(mode);
  const horizontal = mode === "horizontal";
  const [zoom, setZoom] = useState(1); // 1 = fit
  const [pane, setPane] = useState<PageSize | null>(null);
  const [near, setNear] = useState<[number, number]>([page, page]);
  const [draft, setDraft] = useState<string | null>(null); // what's being typed in the page box
  const frame = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const inputId = useId();

  // Where the reader is: a page, how far down it (share of its height), and where that page was laid out.
  const anchor = useRef({ page, fraction: 0, start: -1, size: 0 });
  // A scroll the viewer started itself: its scroll events don't change the current page.
  const jump = useRef<{ x: number; y: number; moving: boolean } | null>(null);
  const smooth = useRef(false);
  const hidden = useRef(false);
  const lastLayout = useRef({ mode, count });
  const touch = useRef<{ x: number; y: number; at: number; atLeft: boolean; atRight: boolean } | null>(null);

  // Follow the pane's size, so "Fit" stays fitted when the divider moves or a sidebar opens or
  // closes. The first size is used at once; later changes wait until resizing stops, so pages
  // aren't redrawn on every frame of a slide or drag.
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let used: PageSize | null = null;
    anchor.current.start = -1;
    const observer = new ResizeObserver(([entry]) => {
      const next = { width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) };
      clearTimeout(timer);
      // Hidden (the Study tab, a collapsed pane): keep the layout, and find the place again when shown.
      if (!next.width || !next.height) {
        hidden.current = true;
        anchor.current.start = -1;
        return;
      }
      const apply = () => {
        hidden.current = false;
        used = next;
        setPane(next);
      };
      // At once for the first size, or when shown again unchanged. A pane that's still sliding
      // open is only a sliver at first, so any other size waits for it to settle.
      const unchanged = used?.width === next.width && used.height === next.height;
      if (hidden.current ? unchanged : !used) apply();
      else timer = setTimeout(apply, 150);
    });
    observer.observe(el);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  /** Where each page is along the scrolling direction (scroll modes, where every page has a slot). */
  function readSpans(): Span[] {
    return Array.from(row.current?.children ?? [], (child) => {
      const el = child as HTMLElement;
      return horizontal ? { start: el.offsetLeft, size: el.offsetWidth } : { start: el.offsetTop, size: el.offsetHeight };
    });
  }

  function updateNear() {
    const el = frame.current;
    if (!el || paged || !el.clientHeight || !row.current?.children.length) return;
    const [from, to] = pagesNear(readSpans(), horizontal ? el.scrollLeft : el.scrollTop, horizontal ? el.clientWidth : el.clientHeight);
    setNear((old) => (old[0] === from && old[1] === to ? old : [from, to]));
  }

  function scrollFrame(x: number, y: number, animate: boolean) {
    const el = frame.current!;
    const left = Math.max(0, Math.min(x, el.scrollWidth - el.clientWidth));
    const top = Math.max(0, Math.min(y, el.scrollHeight - el.clientHeight));
    const target = { x: left, y: top, moving: animate };
    jump.current = target;
    el.scrollTo({ left, top, behavior: animate ? "smooth" : "instant" });
    if (animate) setTimeout(() => (target.moving = false), 1000);
  }

  /** Put the reader's place back after the layout or the page changed. */
  function restore(animate = false) {
    const el = frame.current;
    const at = anchor.current;
    if (!el || !pane || !count || hidden.current || !el.clientHeight) return;
    const fresh = at.start === -1;
    if (paged) {
      // A newly turned page starts at its top.
      if (fresh) el.scrollTo({ left: 0, top: 0, behavior: "instant" });
      at.start = 0;
      return;
    }
    const slot = row.current?.children[at.page - 1] as HTMLElement | undefined;
    if (!slot) return;
    const start = horizontal ? slot.offsetLeft : slot.offsetTop;
    const size = horizontal ? slot.offsetWidth : slot.offsetHeight;
    if (start === at.start && size === at.size) return; // nothing moved: leave the scrolling alone
    at.start = start;
    at.size = size;
    if (horizontal) scrollFrame(start - (el.clientWidth - size) / 2, fresh ? 0 : el.scrollTop, animate);
    else scrollFrame(el.scrollLeft, start + at.fraction * size, animate);
  }

  // The page was changed by a button, the page box, a thumbnail or a file tab: go there.
  const onPage = useEffectEvent(() => {
    if (anchor.current.page === page) return undefined; // scrolling led here
    anchor.current = { page, fraction: 0, start: -1, size: 0 };
    restore(smooth.current);
    smooth.current = false;
    return requestAnimationFrame(updateNear);
  });
  useLayoutEffect(() => {
    const id = onPage();
    return () => {
      if (id) cancelAnimationFrame(id);
    };
  }, [page]);

  // The layout changed (mode, zoom, pane size, a page's size): stay on the same page.
  const onLayout = useEffectEvent(() => {
    // Another mode, or the pages (re)appearing: go to the top of the current page.
    if (lastLayout.current.mode !== mode || lastLayout.current.count !== count) {
      lastLayout.current = { mode, count };
      anchor.current = { page, fraction: 0, start: -1, size: 0 };
    }
    restore();
    return requestAnimationFrame(updateNear);
  });
  useLayoutEffect(() => {
    const id = onLayout();
    return () => cancelAnimationFrame(id);
  }, [mode, zoom, pane, count, layoutKey]);

  function onScroll() {
    const el = frame.current;
    if (!el || paged || !count || hidden.current || !el.clientHeight) return;
    const target = jump.current;
    if (target) {
      const there = Math.abs(el.scrollLeft - target.x) <= 2 && Math.abs(el.scrollTop - target.y) <= 2;
      if (there) target.moving = false;
      if (there || target.moving) return updateNear();
      jump.current = null;
    }
    const spans = readSpans();
    const n = horizontal
      ? currentHorizontal(spans, el.scrollLeft, el.clientWidth)
      : currentVertical(spans, el.scrollTop, el.clientHeight, el.scrollHeight - el.clientHeight);
    const span = spans[n - 1];
    if (!span) return;
    anchor.current = { page: n, start: span.start, size: span.size, fraction: horizontal ? 0 : (el.scrollTop - span.start) / span.size };
    if (n !== page) onPageChange(n);
    updateNear();
  }

  const previous = count ? stepTarget(mode, page, count, -1) : null;
  const next = count ? stepTarget(mode, page, count, 1) : null;

  function goTo(n: number, animate = false) {
    if (!count) return;
    const to = clampPage(n, count);
    if (to === page) {
      anchor.current = { page: to, fraction: 0, start: -1, size: 0 };
      restore();
      return;
    }
    smooth.current = animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    onPageChange(to);
  }

  function step(direction: -1 | 1) {
    const to = direction < 0 ? previous : next;
    if (to !== null) goTo(to, horizontal);
  }

  /** A zoomed-in page pans that way before it turns. */
  function canPan(direction: -1 | 1) {
    const el = frame.current;
    if (!el) return false;
    return direction < 0 ? el.scrollLeft > 1 : el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !count) return;
    if ((e.target as HTMLElement).closest("input, nav")) return;
    const direction = e.key === "ArrowLeft" || e.key === "PageUp" ? -1 : 1;
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowRight":
        if (!horizontal && canPan(direction)) return;
        break;
      case "PageUp":
      case "PageDown":
        if (mode === "vertical") {
          jump.current = null; // the browser scrolls a screenful
          return;
        }
        break;
      case "Home":
      case "End":
        break;
      case "ArrowUp":
      case "ArrowDown":
      case " ":
        jump.current = null;
        return;
      default:
        return;
    }
    e.preventDefault();
    if (e.key === "Home") goTo(1);
    else if (e.key === "End") goTo(count);
    else step(direction);
  }

  function onTouchStart(e: React.TouchEvent) {
    jump.current = null;
    const t = e.touches[0];
    touch.current = paged && e.touches.length === 1 ? { x: t.clientX, y: t.clientY, at: e.timeStamp, atLeft: !canPan(-1), atRight: !canPan(1) } : null;
  }

  // Swipe in the paged modes (the scroll modes swipe by themselves).
  function onTouchEnd(e: React.TouchEvent) {
    const from = touch.current;
    touch.current = null;
    if (!from || e.touches.length) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - from.x;
    const dy = t.clientY - from.y;
    // A quick, clearly sideways stroke: not a scroll, a long press or a text selection.
    if (Math.abs(dx) < 50 || Math.abs(dx) < 1.5 * Math.abs(dy) || e.timeStamp - from.at > 800) return;
    if (window.getSelection()?.toString()) return;
    if (dx < 0 && from.atRight) step(1);
    else if (dx > 0 && from.atLeft) step(-1);
  }

  function submitPage(always: boolean) {
    const n = Number(draft ?? page);
    setDraft(null);
    if (n && count && (always || clampPage(n, count) !== page)) goTo(n);
  }

  // ---- Sizes. "Fit" is the pane's width, or the whole page when pages sit side by side. ----
  const half = pane ? Math.floor((pane.width - GAP - 2) / 2) : 0;

  function boxOf(n: number): PageBox {
    const base = sizeOf(n);
    const width = (mode === "spread" ? half : pane!.width - 2) - 2 * margin.x;
    const height = horizontal || mode === "spread" ? pane!.height - 2 * GAP - 2 * margin.y : Infinity;
    const scale = Math.max(0.01, Math.min(width / base.width, height / base.height, maxFit)) * zoom;
    return { width: Math.floor(base.width * scale), height: Math.floor(base.height * scale), scale };
  }

  function belowWidth(box: PageBox) {
    if (mode === "spread") return half - 2 * margin.x;
    const full = pane!.width - 2 * margin.x;
    return horizontal ? Math.max(box.width, Math.min(240, full)) : full;
  }

  const slotWidth = (n: number) => {
    const box = boxOf(n);
    return (renderBelow ? Math.max(box.width, belowWidth(box)) : box.width) + 2 * margin.x;
  };

  const shown = paged && count ? pagesShown(mode, page, count) : [];
  // The paged modes draw the next page or spread ahead of time, out of sight.
  const ahead = paged && next !== null ? pagesShown(mode, next, count) : [];
  const numbers = !pane || !count ? [] : paged ? [...shown, ...ahead] : Array.from({ length: count }, (_, i) => i + 1);

  let rowClass = "flex w-max min-w-full";
  let rowStyle: React.CSSProperties = { gap: GAP };
  if (mode === "vertical") rowClass += " flex-col items-center";
  else if (horizontal) {
    rowClass += " min-h-full items-start";
    // Room at both ends, so the first and last page can rest in the middle too.
    const end = (n: number) => (pane && count ? Math.max(GAP, Math.floor((pane.width - slotWidth(n)) / 2)) : GAP);
    rowStyle = { gap: GAP, paddingBlock: GAP, paddingLeft: end(1), paddingRight: end(count) };
  } else {
    rowClass += " items-start justify-center";
    if (mode === "spread") {
      rowClass += " min-h-full";
      rowStyle = { gap: GAP, paddingBlock: GAP };
    }
  }

  const zoomIndex = ZOOMS.indexOf(zoom);
  const status = !count ? "" : shown.length > 1 ? `${name}, pages ${shown[0]} and ${shown[1]} of ${count}` : `${name}, page ${page} of ${count}`;

  return (
    <div className="flex h-full min-h-0 flex-col" onKeyDown={onKeyDown}>
      <div className="@container shrink-0 border-b border-border">
        {/* One row at any width: buttons narrow first, and it scrolls sideways rather than wrap. */}
        <div className="flex items-center gap-0.5 overflow-x-auto px-1 py-1.5 text-sm @max-[20rem]:gap-0 @max-[20rem]:px-0 @min-[35.5rem]:px-2">
          <ToolbarButton label={mode === "spread" ? "Previous pages" : "Previous page"} onClick={() => step(-1)} disabled={previous === null}>
            <path d="m15 6-6 6 6 6" />
          </ToolbarButton>
          <form
            className="flex shrink-0 items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              submitPage(true);
            }}
          >
            <label htmlFor={inputId} className="sr-only">
              Page number
            </label>
            <input
              id={inputId}
              inputMode="numeric"
              value={draft ?? String(page)}
              onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
              onBlur={() => submitPage(false)}
              className="h-8 w-9 rounded-lg border border-field-border bg-field text-center tabular-nums @max-[20rem]:w-8 @min-[24rem]:w-11"
            />
            <span className="whitespace-nowrap text-muted tabular-nums">/ {count || "…"}</span>
          </form>
          <ToolbarButton label={mode === "spread" ? "Next pages" : "Next page"} onClick={() => step(1)} disabled={next === null}>
            <path d="m9 6 6 6-6 6" />
          </ToolbarButton>
          <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-border @max-[20rem]:hidden" />
          <ToolbarButton label="Zoom out" onClick={() => setZoom(ZOOMS[Math.max(0, zoomIndex - 1)])} disabled={zoomIndex <= 0}>
            <path d="M5 12h14" />
          </ToolbarButton>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="h-8 min-w-9 shrink-0 rounded-lg px-1 text-xs font-semibold tabular-nums hover:bg-subtle @min-[24rem]:min-w-11"
            title={horizontal || mode === "spread" ? "Fit the whole page" : "Fit to width"}
          >
            {zoom === 1 ? "Fit" : `${Math.round(zoom * 100)}%`}
          </button>
          <ToolbarButton label="Zoom in" onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, zoomIndex + 1)])} disabled={zoomIndex >= ZOOMS.length - 1}>
            <path d="M5 12h14M12 5v14" />
          </ToolbarButton>
          <ViewModeSwitch mode={mode} onChange={saveViewMode} spreadAvailable={!narrow} />
          <span className="sr-only" role="status">
            {status}
          </span>
        </div>
      </div>

      <div className="@container flex min-h-0 flex-1">
        {aside}
        <div className="relative min-h-0 min-w-0 flex-1">
          <div
            ref={frame}
            role="region"
            aria-label={`Pages of ${name}`}
            tabIndex={0}
            data-view-mode={mode}
            onScroll={onScroll}
            onWheel={() => (jump.current = null)}
            onPointerDown={() => (jump.current = null)}
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
            className={`relative h-full w-full overflow-auto [overflow-anchor:none] focus-visible:-outline-offset-2 ${background} ${
              horizontal ? `snap-x overscroll-x-contain ${zoom > 1 ? "snap-proximity" : "snap-mandatory"}` : ""
            } ${mode === "vertical" || mode === "single" ? "[scrollbar-gutter:stable]" : ""}`}
            // Sideways strokes turn the page here, so the browser mustn't take them (unless zoomed in).
            style={paged && zoom <= 1 ? { touchAction: "pan-y pinch-zoom" } : undefined}
          >
            {message ?? (
              <div ref={row} className={rowClass} style={rowStyle}>
                {numbers.map((n) => {
                  const offstage = ahead.includes(n);
                  const draw = paged || n === page || (n >= near[0] && n <= near[1]);
                  const box = boxOf(n);
                  return (
                    <div
                      key={n}
                      data-slot={n}
                      aria-hidden={offstage || undefined}
                      className={
                        offstage
                          ? "invisible absolute left-0 top-0 h-0 w-0 overflow-hidden"
                          : `shrink-0 ${horizontal ? "snap-center" : ""} ${(horizontal || mode === "spread") && !renderBelow ? "my-auto" : ""}`
                      }
                      style={offstage ? undefined : { padding: `${margin.y}px ${margin.x}px` }}
                    >
                      <div className={`mx-auto ${draw ? "" : "bg-paper shadow-sm"}`} style={{ width: box.width, height: box.height }}>
                        {draw && renderPage(n, box)}
                      </div>
                      {renderBelow && (
                        <div className="mx-auto" style={{ width: belowWidth(box) }}>
                          {renderBelow(n)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          {busy && <ProgressBar />}
        </div>
      </div>
    </div>
  );
}

export function ProgressBar() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1 overflow-hidden">
      <div className="progress-indeterminate h-full w-1/3 bg-foreground" />
    </div>
  );
}

function ToolbarButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="grid h-8 w-7 min-w-6 place-items-center rounded-lg hover:bg-subtle disabled:opacity-35 @min-[24rem]:w-8"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </button>
  );
}
