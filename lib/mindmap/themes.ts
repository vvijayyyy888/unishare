import type { ThemeId } from "./model";

export interface MapPalette {
  /** The canvas behind the map. */
  canvas: string;
  /** Central topic. */
  central: { fill: string; text: string };
  /** Main branch colours, used in turn; lines and subtopic underlines use the same colour. */
  branches: string[];
  /** Line and underline colours, when the fills are too pale to read as lines on the canvas. */
  lines?: string[];
  /** Subtopic text. */
  text: string;
  muted: string;
}

export interface MapTheme {
  id: ThemeId;
  label: string;
  light: MapPalette;
  dark: MapPalette;
}

const LIGHT_CANVAS = "#f7f6f3";
const DARK_CANVAS = "#0a0a0d";

export const THEMES: MapTheme[] = [
  {
    id: "classic",
    label: "Classic",
    light: {
      canvas: LIGHT_CANVAS,
      central: { fill: "#16161a", text: "#ffffff" },
      branches: ["#2563eb", "#c2410c", "#15803d", "#b91c1c", "#7c3aed", "#0f766e", "#a16207", "#be185d"],
      text: "#1c1c1f",
      muted: "#5b5b63",
    },
    dark: {
      canvas: DARK_CANVAS,
      central: { fill: "#f4f4f5", text: "#111113" },
      branches: ["#60a5fa", "#fb923c", "#4ade80", "#f87171", "#a78bfa", "#2dd4bf", "#facc15", "#f472b6"],
      text: "#ededf0",
      muted: "#a3a3ad",
    },
  },
  {
    id: "pastel",
    label: "Pastel",
    light: {
      canvas: "#faf8f5",
      central: { fill: "#2b2d42", text: "#ffffff" },
      branches: ["#93c5fd", "#fdba74", "#86efac", "#fca5a5", "#c4b5fd", "#5eead4", "#fde047", "#f9a8d4"],
      lines: ["#3b82f6", "#c2410c", "#15803d", "#dc2626", "#7c3aed", "#0f766e", "#a16207", "#db2777"],
      text: "#1f2030",
      muted: "#5a5c6e",
    },
    dark: {
      canvas: "#0f0f13",
      central: { fill: "#e9e7f5", text: "#16161d" },
      branches: ["#bfdbfe", "#fed7aa", "#bbf7d0", "#fecaca", "#ddd6fe", "#99f6e4", "#fef08a", "#fbcfe8"],
      text: "#ececf2",
      muted: "#a9a9b6",
    },
  },
  {
    id: "mono",
    label: "Mono",
    light: {
      canvas: "#f5f5f5",
      central: { fill: "#0a0a0a", text: "#ffffff" },
      branches: ["#262626", "#404040", "#525252", "#3f3f46", "#27272a", "#4b5563", "#374151", "#52525b"],
      text: "#141414",
      muted: "#525252",
    },
    dark: {
      canvas: "#191919",
      central: { fill: "#fafafa", text: "#0a0a0a" },
      branches: ["#e5e5e5", "#d4d4d4", "#a3a3a3", "#d4d4d8", "#e4e4e7", "#cbd5e1", "#b8b8b8", "#c4c4cc"],
      text: "#f0f0f0",
      muted: "#a3a3a3",
    },
  },
  {
    id: "ocean",
    label: "Ocean",
    light: {
      canvas: "#f3f7f9",
      central: { fill: "#0c2d48", text: "#ffffff" },
      branches: ["#0369a1", "#0e7490", "#1d4ed8", "#0f766e", "#4338ca", "#155e75", "#0284c7", "#3730a3"],
      text: "#0f1f2b",
      muted: "#4a5d6b",
    },
    dark: {
      canvas: "#0f1a22",
      central: { fill: "#e0f2fe", text: "#0c2d48" },
      branches: ["#38bdf8", "#22d3ee", "#60a5fa", "#2dd4bf", "#818cf8", "#67e8f9", "#7dd3fc", "#a5b4fc"],
      text: "#e6f1f7",
      muted: "#9fb3c1",
    },
  },
];

export const themeById = (id: ThemeId) => THEMES.find((t) => t.id === id) ?? THEMES[0];

// ---- Contrast (WCAG 2.1) ----

function luminance(hex: string): number {
  const v = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const DARK_TEXT = "#111113";
const LIGHT_TEXT = "#ffffff";

/** White or near-black text, whichever reads better on `fill`. */
export function textOn(fill: string): string {
  return contrast(fill, LIGHT_TEXT) >= contrast(fill, DARK_TEXT) ? LIGHT_TEXT : DARK_TEXT;
}

export const branchColor = (palette: MapPalette, index: number) => palette.branches[index % palette.branches.length];
export const lineColor = (palette: MapPalette, index: number) => (palette.lines ?? palette.branches)[index % palette.branches.length];

/** Contrast problems in a palette: text below 4.5:1, or lines below 3:1 against the canvas. */
export function auditPalette(p: MapPalette): string[] {
  const problems: string[] = [];
  if (contrast(p.central.fill, p.central.text) < 4.5) problems.push("central text");
  if (contrast(p.canvas, p.text) < 4.5) problems.push("subtopic text");
  if (contrast(p.canvas, p.muted) < 4.5) problems.push("muted text");
  p.branches.forEach((c, i) => {
    if (contrast(c, textOn(c)) < 4.5) problems.push(`branch ${i + 1} label`);
    const line = (p.lines ?? p.branches)[i];
    if (contrast(line, p.canvas) < 3) problems.push(`branch ${i + 1} line (${contrast(line, p.canvas).toFixed(2)})`);
  });
  return problems;
}
