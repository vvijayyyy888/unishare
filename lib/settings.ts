// Appearance settings (Settings → General): theme, text size and font. Shared by the server (the
// inline script, validation) and the browser. No "use client": the root layout imports
// `appearanceScript`. The theme itself lives in lib/theme.ts (its own key and script).
//
// Text size and font are remembered per device in localStorage and put on <html> before the first
// paint as data-text-size / data-font. globals.css applies them inside the app only ([data-app]),
// so the landing and legal pages keep their own design; the logo alone takes the font everywhere.
// Signed-in users also have them saved to their account (user_settings, through /api/settings).
// The logo style is kept the same way on the device (data-logo-style), but not in the account.

import { isTheme, type Theme } from "./theme";

/** The text size stops, smallest to largest. The scale multiplies the root font size, so every rem follows. */
export const TEXT_SIZES = [
  { id: "xs", label: "Extra small", scale: 0.85 },
  { id: "s", label: "Small", scale: 0.92 },
  { id: "m", label: "Default", scale: 1 },
  { id: "l", label: "Large", scale: 1.12 },
  { id: "xl", label: "Extra large", scale: 1.25 },
] as const;
export type TextSize = (typeof TEXT_SIZES)[number]["id"];
export const DEFAULT_TEXT_SIZE: TextSize = "m";

/**
 * Fonts for the app's text. "default" is the site font (Geist); the others load only when chosen.
 * Korean text uses the device's Korean font with every one of them (globals.css). Noto Sans KR was
 * left out: self-hosted, its 124 @font-face rules added about 28 KB (gzip) of CSS to every app page.
 */
export const FONTS = [
  { id: "default", label: "Default (Geist)" },
  { id: "system", label: "System UI" },
  { id: "inter", label: "Inter" },
  { id: "dm-sans", label: "DM Sans" },
  { id: "jakarta", label: "Plus Jakarta Sans" },
  { id: "atkinson", label: "Atkinson Hyperlegible" },
  { id: "lora", label: "Lora" },
  { id: "mono", label: "JetBrains Mono" },
] as const;
export type FontId = (typeof FONTS)[number]["id"];
export const DEFAULT_FONT: FontId = "default";

/**
 * The logo's font (Settings → General): "match" is the font above; the others are display fonts used by
 * the logo only, fetched only when chosen. Kept on the device: the account's settings (user_settings)
 * take only theme, text size and font.
 */
export const LOGO_STYLES = [
  { id: "match", label: "Match my font" },
  { id: "unbounded", label: "Unbounded" },
  { id: "syne", label: "Syne" },
  { id: "bagel", label: "Bagel Fat One" },
  { id: "climate", label: "Climate Crisis" },
] as const;
export type LogoStyle = (typeof LOGO_STYLES)[number]["id"];
export const DEFAULT_LOGO_STYLE: LogoStyle = "match";

export const TEXT_SIZE_KEY = "unishare:text-size";
export const FONT_KEY = "unishare:font";
export const LOGO_STYLE_KEY = "unishare:logo-style";

export const isTextSize = (value: unknown): value is TextSize => TEXT_SIZES.some((s) => s.id === value);
export const isFont = (value: unknown): value is FontId => FONTS.some((f) => f.id === value);
export const isLogoStyle = (value: unknown): value is LogoStyle => LOGO_STYLES.some((l) => l.id === value);

export const textSizeIndex = (size: TextSize) => TEXT_SIZES.findIndex((s) => s.id === size);
export const textSizeLabel = (size: TextSize) => TEXT_SIZES[textSizeIndex(size)].label;

/** Everything Settings → General stores. */
export interface Appearance {
  theme: Theme;
  textSize: TextSize;
  font: FontId;
}
export const DEFAULT_APPEARANCE: Appearance = { theme: "system", textSize: DEFAULT_TEXT_SIZE, font: DEFAULT_FONT };

/**
 * What the account stores, after checking: only known keys with allowed values; anything else is
 * dropped. For values read back from the server (the server itself refuses bad input, see
 * lib/settings-schema.ts).
 */
export function cleanAppearance(value: unknown): Partial<Appearance> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const v = value as Record<string, unknown>;
  const out: Partial<Appearance> = {};
  if (isTheme(v.theme)) out.theme = v.theme;
  if (isTextSize(v.textSize)) out.textSize = v.textSize;
  if (isFont(v.font)) out.font = v.font;
  return out;
}

/**
 * The text size slider's keyboard: the stop a key moves to from stop `index`, or null for keys
 * it doesn't handle. Arrows step by one (left and down smaller, right and up larger), Home and
 * End go to the ends, Page Up / Page Down step by one too.
 */
export function textSizeStep(index: number, key: string): number | null {
  const last = TEXT_SIZES.length - 1;
  const clamp = (i: number) => Math.min(last, Math.max(0, i));
  switch (key) {
    case "ArrowLeft":
    case "ArrowDown":
    case "PageDown":
      return clamp(index - 1);
    case "ArrowRight":
    case "ArrowUp":
    case "PageUp":
      return clamp(index + 1);
    case "Home":
      return 0;
    case "End":
      return last;
    default:
      return null;
  }
}

const NOT_DEFAULT_SIZES = TEXT_SIZES.map((s) => s.id).filter((id) => id !== DEFAULT_TEXT_SIZE);
const NOT_DEFAULT_FONTS = FONTS.map((f) => f.id).filter((id) => id !== DEFAULT_FONT);
const NOT_DEFAULT_LOGO_STYLES = LOGO_STYLES.map((l) => l.id).filter((id) => id !== DEFAULT_LOGO_STYLE);

/**
 * Runs in <head> before the first paint: puts the saved text size, font and logo style on <html>. Only
 * known, non-default values are applied, so a broken or old value just leaves the defaults; blocked
 * storage leaves them too.
 */
export const appearanceScript = `(function(){try{var r=document.documentElement,s=null,f=null,l=null;try{s=localStorage.getItem(${JSON.stringify(
  TEXT_SIZE_KEY,
)});f=localStorage.getItem(${JSON.stringify(FONT_KEY)});l=localStorage.getItem(${JSON.stringify(LOGO_STYLE_KEY)})}catch(e){}if(${JSON.stringify(
  NOT_DEFAULT_SIZES,
)}.indexOf(s)>=0)r.setAttribute("data-text-size",s);if(${JSON.stringify(NOT_DEFAULT_FONTS)}.indexOf(f)>=0)r.setAttribute("data-font",f);if(${JSON.stringify(
  NOT_DEFAULT_LOGO_STYLES,
)}.indexOf(l)>=0)r.setAttribute("data-logo-style",l)}catch(e){}})()`;
