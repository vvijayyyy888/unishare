// The UniShare cap, in a 400 × 200 drawing space: a mortarboard with its tassel, in one colour
// (currentColor on a page; the share images pass theirs in). The app's icons (app/icon.svg,
// app/apple-icon.png, app/favicon.ico) are the same drawing with thicker strokes, saved as files.

const BOARD = "M200 40 L292 74 L200 108 L108 74 Z";
const BODY = "M150 106 V126 Q200 152 250 126 V106";
const CORD = "M284 88 V122";
const THREADS = "M284 135 L275 158 M284 135 V162 M284 135 L293 158";
const KNOT = { cx: 284, cy: 129, r: 5.5 };

/** The drawing's own box, with a little room around the strokes. */
export const CAP_VIEWBOX = "103 34 195 133";

export function CapShapes() {
  return (
    <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <path d={BOARD} strokeWidth="6" fill="currentColor" />
      <path d={BODY} strokeWidth="14" />
      <path d={CORD} strokeWidth="6" />
      <circle {...KNOT} fill="currentColor" />
      <path d={THREADS} strokeWidth="5" />
    </g>
  );
}

/** The cap as SVG text in the colour given, for pictures drawn outside a page (the share images). */
export function capSvg(color: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${CAP_VIEWBOX}" fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round"><path d="${BOARD}" stroke-width="6" fill="${color}"/><path d="${BODY}" stroke-width="14"/><path d="${CORD}" stroke-width="6"/><circle cx="${KNOT.cx}" cy="${KNOT.cy}" r="${KNOT.r}" fill="${color}"/><path d="${THREADS}" stroke-width="5"/></svg>`;
}
