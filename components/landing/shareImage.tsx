import { ImageResponse } from "next/og";
import { landing } from "@/lib/landing";

// The image shown when the site is shared (Open Graph and Twitter cards). Drawn
// at build time with next/og, in the site's monochrome look. Colours are literal
// here: it's a picture, not a page, so it can't follow the theme.
export const shareImageSize = { width: 1200, height: 630 };
export const shareImageAlt = landing.meta.ogAlt;

// The light theme's tokens (app/globals.css): next/og can't read CSS variables.
const INK = "#0f172a";
const PAPER = "#f8fafc";
const CARD = "#ffffff";
const MUTED = "#555b69";
const LINE = "#e1e3e7";
const PRIMARY = "#4f46e5";
const ON_PRIMARY = "#ffffff";

export function renderShareImage() {
  const tools = ["Summary", "Quiz", "Mind map", "Core concepts", "Tutor"];
  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", height: "100%", padding: 72, background: PAPER, color: INK }}>
        <div style={{ display: "flex", alignItems: "center", fontSize: 34, fontWeight: 700, letterSpacing: -1 }}>UniShare</div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 78, fontWeight: 700, letterSpacing: -3, lineHeight: 1.04, maxWidth: 960 }}>{landing.hero.title}</div>
          <div style={{ marginTop: 26, fontSize: 30, color: MUTED, maxWidth: 900, lineHeight: 1.35 }}>
            Share and find course materials by university, course and professor.
          </div>
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          {tools.map((tool, i) => (
            <div
              key={tool}
              style={{
                display: "flex",
                padding: "10px 22px",
                borderRadius: 999,
                fontSize: 24,
                border: `2px solid ${i === 0 ? PRIMARY : LINE}`,
                background: i === 0 ? PRIMARY : CARD,
                color: i === 0 ? ON_PRIMARY : INK,
              }}
            >
              {tool}
            </div>
          ))}
        </div>
      </div>
    ),
    shareImageSize,
  );
}
