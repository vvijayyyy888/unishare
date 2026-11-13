// Tidy-tree layouts for the mind map: logic chart (grows right), balanced mind
// map (left and right), org chart (grows down) and an indented tree. Sizes are
// estimated from the text with the same fonts and widths the nodes render with.

import type { LayoutKind, Topic } from "./model";

export type Level = "central" | "main" | "sub";

export const LEVEL_STYLE: Record<Level, { font: string; size: number; weight: number; lineHeight: number; maxWidth: number; padX: number; padY: number }> = {
  central: { font: "700 18px", size: 18, weight: 700, lineHeight: 24, maxWidth: 240, padX: 22, padY: 14 },
  main: { font: "600 15px", size: 15, weight: 600, lineHeight: 20, maxWidth: 210, padX: 16, padY: 10 },
  sub: { font: "400 13.5px", size: 13.5, weight: 400, lineHeight: 18, maxWidth: 200, padX: 4, padY: 5 },
};

/** Room for the marker badge (18 px) and the note icon (16 px), each plus the 6 px gap beside the label. */
export const BADGE_SPACE = 24;
export const NOTE_SPACE = 22;
/** Rendering differs from canvas measurement by a pixel or two; keep a little slack so labels wrap as planned. */
const SLACK = 6;

export const levelOf = (depth: number): Level => (depth === 0 ? "central" : depth === 1 ? "main" : "sub");

export interface Placed {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  depth: number;
  level: Level;
  /** Which way this topic's branch grows. */
  side: "right" | "left" | "down" | "tree";
  /** Index of its main branch (for colour); -1 for the central topic. */
  branch: number;
  parentId?: string;
  /** Number of children (shown in the collapse knob), and whether they are hidden. */
  childCount: number;
  collapsed: boolean;
}

export interface LayoutResult {
  placed: Map<string, Placed>;
  /** Parent → child links, in drawing order. */
  links: { id: string; source: string; target: string }[];
}

type Measure = (text: string, level: Level) => number;

let canvas: CanvasRenderingContext2D | null | undefined;
let pageFont = "";

/** Text width in pixels: measured with a canvas in the page's own font in the browser, estimated elsewhere. */
export const measureText: Measure = (text, level) => {
  const style = LEVEL_STYLE[level];
  if (canvas === undefined) canvas = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  if (canvas) {
    // The resolved family list (e.g. the Geist font Next.js loaded), so widths match what is drawn.
    pageFont ||= getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    canvas.font = `${style.font} ${pageFont}`;
    return canvas.measureText(text).width + 1;
  }
  return text.length * style.size * 0.56;
};

export function topicSize(topic: Topic, level: Level, measure: Measure = measureText) {
  const s = LEVEL_STYLE[level];
  const extras = (topic.marker ? BADGE_SPACE : 0) + (topic.note ? NOTE_SPACE : 0);
  const inner = s.maxWidth - s.padX * 2 - extras;
  const textWidth = measure(topic.label, level) + SLACK;
  const lines = Math.max(1, Math.ceil(textWidth / inner));
  const w = Math.ceil(Math.min(textWidth, inner) + s.padX * 2 + extras);
  const h = Math.ceil(lines * s.lineHeight + s.padY * 2 + (level === "sub" ? 2 : 0));
  return { w: Math.max(w, level === "sub" ? 24 : 48), h };
}

const GAP = {
  /** Horizontal gap from the central topic to main branches, and between deeper levels. */
  rootX: 64,
  childX: 36,
  /** Vertical gap between siblings. */
  mainY: 22,
  subY: 6,
  /** Org chart. */
  orgY: 46,
  orgX: 18,
  /** Indented tree. */
  indent: 30,
  row: 8,
};

/** Lay out the visible tree (collapsed topics hide their children). */
export function layoutMap(root: Topic, kind: LayoutKind, measure: Measure = measureText): LayoutResult {
  const placed = new Map<string, Placed>();
  const links: LayoutResult["links"] = [];
  const sizes = new Map<string, { w: number; h: number }>();
  const visibleChildren = (t: Topic) => (t.collapsed ? [] : t.children);
  const sizeOf = (t: Topic, depth: number) => {
    let s = sizes.get(t.id);
    if (!s) {
      s = topicSize(t, levelOf(depth), measure);
      sizes.set(t.id, s);
    }
    return s;
  };
  const put = (t: Topic, depth: number, x: number, y: number, side: Placed["side"], branch: number, parentId?: string) => {
    const s = sizeOf(t, depth);
    placed.set(t.id, {
      id: t.id,
      x: Math.round(x),
      y: Math.round(y),
      ...s,
      depth,
      level: levelOf(depth),
      side,
      branch,
      parentId,
      childCount: t.children.length,
      collapsed: !!t.collapsed && t.children.length > 0,
    });
    if (parentId) links.push({ id: `${parentId}->${t.id}`, source: parentId, target: t.id });
  };

  // ---- Horizontal (logic chart and both halves of the mind map) ----
  const heights = new Map<string, number>();
  const blockHeight = (t: Topic, depth: number): number => {
    const cached = heights.get(t.id);
    if (cached !== undefined) return cached;
    const kids = visibleChildren(t);
    const gap = depth + 1 === 1 ? GAP.mainY : GAP.subY;
    const childrenH = kids.reduce((sum, c, i) => sum + blockHeight(c, depth + 1) + (i ? gap : 0), 0);
    const h = Math.max(sizeOf(t, depth).h, childrenH);
    heights.set(t.id, h);
    return h;
  };
  const placeHorizontal = (t: Topic, depth: number, x: number, top: number, dir: 1 | -1, branch: number, parentId?: string) => {
    const s = sizeOf(t, depth);
    const block = blockHeight(t, depth);
    put(t, depth, x, top + (block - s.h) / 2, dir > 0 ? "right" : "left", branch, parentId);
    const kids = visibleChildren(t);
    const gap = depth + 1 === 1 ? GAP.mainY : GAP.subY;
    const childrenH = kids.reduce((sum, c, i) => sum + blockHeight(c, depth + 1) + (i ? gap : 0), 0);
    let y = top + (block - childrenH) / 2;
    const gapX = depth === 0 ? GAP.rootX : GAP.childX;
    for (const [i, c] of kids.entries()) {
      const cs = sizeOf(c, depth + 1);
      const cx = dir > 0 ? x + s.w + gapX : x - gapX - cs.w;
      placeHorizontal(c, depth + 1, cx, y, dir, depth === 0 ? i : branch, t.id);
      y += blockHeight(c, depth + 1) + gap;
    }
  };

  if (kind === "logic") {
    placeHorizontal(root, 0, 0, 0, 1, -1);
  } else if (kind === "mindmap") {
    const kids = visibleChildren(root);
    const rs = sizeOf(root, 0);
    // Balance by height: the first branches go right (top to bottom), the rest left, clockwise like XMind.
    const total = kids.reduce((sum, c) => sum + blockHeight(c, 1), 0);
    let acc = 0;
    let split = kids.length;
    for (const [i, c] of kids.entries()) {
      if (acc >= total / 2 && i > 0) {
        split = i;
        break;
      }
      acc += blockHeight(c, 1);
    }
    const right = kids.slice(0, split).map((c, i) => ({ c, i }));
    const left = kids.slice(split).map((c, i) => ({ c, i: i + split })).reverse();
    const sideHeight = (list: typeof right) => list.reduce((sum, { c }, k) => sum + blockHeight(c, 1) + (k ? GAP.mainY : 0), 0);
    const tallest = Math.max(sideHeight(right), sideHeight(left), rs.h);
    put(root, 0, 0, (tallest - rs.h) / 2, "right", -1);
    for (const [list, dir] of [[right, 1], [left, -1]] as const) {
      let y = (tallest - sideHeight(list)) / 2;
      for (const { c, i } of list) {
        const cs = sizeOf(c, 1);
        const cx = dir > 0 ? rs.w + GAP.rootX : -GAP.rootX - cs.w;
        placeHorizontal(c, 1, cx, y, dir, i, root.id);
        y += blockHeight(c, 1) + GAP.mainY;
      }
    }
  } else if (kind === "org") {
    // ---- Org chart: grows downward ----
    const widths = new Map<string, number>();
    const blockWidth = (t: Topic, depth: number): number => {
      const cached = widths.get(t.id);
      if (cached !== undefined) return cached;
      const kids = visibleChildren(t);
      const childrenW = kids.reduce((sum, c, i) => sum + blockWidth(c, depth + 1) + (i ? GAP.orgX : 0), 0);
      const w = Math.max(sizeOf(t, depth).w, childrenW);
      widths.set(t.id, w);
      return w;
    };
    const placeDown = (t: Topic, depth: number, left: number, y: number, branch: number, parentId?: string) => {
      const s = sizeOf(t, depth);
      const block = blockWidth(t, depth);
      put(t, depth, left + (block - s.w) / 2, y, "down", branch, parentId);
      const kids = visibleChildren(t);
      const childrenW = kids.reduce((sum, c, i) => sum + blockWidth(c, depth + 1) + (i ? GAP.orgX : 0), 0);
      let x = left + (block - childrenW) / 2;
      // Children of one row share a top line, so rows stay level.
      const rowTop = y + s.h + GAP.orgY;
      for (const [i, c] of kids.entries()) {
        placeDown(c, depth + 1, x, rowTop, depth === 0 ? i : branch, t.id);
        x += blockWidth(c, depth + 1) + GAP.orgX;
      }
    };
    placeDown(root, 0, 0, 0, -1);
  } else {
    // ---- Indented tree: one topic per row ----
    let y = 0;
    const placeRow = (t: Topic, depth: number, branch: number, parentId?: string) => {
      const s = sizeOf(t, depth);
      put(t, depth, depth * GAP.indent, y, "tree", branch, parentId);
      y += s.h + GAP.row;
      for (const [i, c] of visibleChildren(t).entries()) placeRow(c, depth + 1, depth === 0 ? i : branch, t.id);
    };
    placeRow(root, 0, -1);
  }
  return { placed, links };
}

/** The bounding box of a set of placed topics. */
export function boundsOf(items: { x: number; y: number; w: number; h: number }[]) {
  const x = Math.min(...items.map((p) => p.x));
  const y = Math.min(...items.map((p) => p.y));
  return { x, y, w: Math.max(...items.map((p) => p.x + p.w)) - x, h: Math.max(...items.map((p) => p.y + p.h)) - y };
}
