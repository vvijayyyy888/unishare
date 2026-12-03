// The server's check of what Settings → General sends to /api/settings: an object with only these
// keys, each with an allowed value. Anything else is refused (400) and never stored. (The database
// checks the same in user_settings, see add_settings_feedback.sql.) Server code: the browser has
// the lighter cleanAppearance() in lib/settings.ts.
import { z } from "zod";
import type { Theme } from "./theme";
import { FONTS, TEXT_SIZES, type FontId, type TextSize } from "./settings";

const THEME_IDS = ["light", "dark", "system"] as const satisfies readonly Theme[];
const SIZE_IDS = TEXT_SIZES.map((s) => s.id) as [TextSize, ...TextSize[]];
const FONT_IDS = FONTS.map((f) => f.id) as [FontId, ...FontId[]];

export const settingsSchema = z.strictObject({
  theme: z.enum(THEME_IDS).optional(),
  textSize: z.enum(SIZE_IDS).optional(),
  font: z.enum(FONT_IDS).optional(),
});

export type StoredSettings = z.infer<typeof settingsSchema>;

/** The largest body /api/settings reads (the real thing is under 60 bytes). */
export const SETTINGS_BODY_LIMIT = 1000;

export function parseSettings(input: unknown): { ok: true; settings: StoredSettings } | { ok: false; error: string } {
  const result = settingsSchema.safeParse(input);
  if (result.success) return { ok: true, settings: result.data };
  return { ok: false, error: "Settings can only be theme, text size and font, with one of their values." };
}
