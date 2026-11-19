// Positions inside a scene, in em of the canvas (scenes.css sizes everything in
// em, so the layout is the same at every width). Elements in the content area are
// placed with abs(); the pointer's waypoints use the same numbers through pm()/pc(),
// so it lands exactly on what it clicks.

/** The canvas, in em: 16:11. */
export const W = 46.5;
export const H = (46.5 * 11) / 16;
/** Where the content area starts (after the sidebar and the top bar). */
const MAIN_X = 7.4;
const MAIN_Y = 3.2;

/** A point in the content area (em from its top left), as % of the canvas. */
export const pm = (x: number, y: number): [number, number] => [((x + MAIN_X) / W) * 100, ((y + MAIN_Y) / H) * 100];
/** A point on the canvas itself (em from its top left), as % of the canvas. */
export const pc = (x: number, y: number): [number, number] => [(x / W) * 100, (y / H) * 100];

/** n canvas units (--u, the canvas's em), whatever the element's own font size. */
export const u = (n: number) => `calc(var(--u) * ${n})`;

/** An absolutely placed box in the content area, in canvas units. */
export const abs = (x: number, y: number, w?: number, h?: number): React.CSSProperties => ({
  position: "absolute",
  left: u(x),
  top: u(y),
  ...(w !== undefined ? { width: u(w) } : {}),
  ...(h !== undefined ? { height: u(h) } : {}),
});
