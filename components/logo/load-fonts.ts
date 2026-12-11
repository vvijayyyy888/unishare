// Fonts the logo's name may need that a page doesn't already have. Each is fetched only once it is the
// one chosen, so a first visit pays for none of them.

import type { LogoStyle } from "@/lib/settings";

type DisplayStyle = Exclude<LogoStyle, "match">;
type LoadedFont = { default: { style: { fontFamily: string; fontWeight?: number } } };

const DISPLAY: Record<DisplayStyle, () => Promise<LoadedFont>> = {
  unbounded: () => import("./fonts/unbounded"),
  syne: () => import("./fonts/syne"),
  bagel: () => import("./fonts/bagel-fat-one"),
  climate: () => import("./fonts/climate-crisis"),
};

/** The font family and weight of a logo style, once its font is really there; rejects if it can't be had. */
export async function loadDisplayFont(style: DisplayStyle): Promise<{ family: string; weight: string }> {
  const { fontFamily, fontWeight = 400 } = (await DISPLAY[style]()).default.style;
  // The font itself, without the fallback next/font lists after it (which would always "load").
  const faces = await document.fonts.load(`${fontWeight} 40px ${fontFamily.split(",")[0]}`, "UniShare");
  if (faces.length === 0) throw new Error(`the ${style} font isn't available`);
  return { family: fontFamily, weight: String(fontWeight) };
}

/** The classes that define Settings' fonts, for a page outside the app (the app's root has them already). */
export async function appFontClasses(): Promise<string> {
  return (await import("@/app/(app)/fonts")).appFontVariables;
}
