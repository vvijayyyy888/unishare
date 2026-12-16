import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import InlineScript from "@/components/InlineScript";
import ThemeProvider from "@/components/ThemeProvider";
import { layoutScript } from "@/lib/layout-prefs";
import { appearanceScript } from "@/lib/settings";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { themeScript } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_NAME,
  description: "Share study materials and learn from them with AI study tools.",
};

/**
 * Shared by the whole site: fonts, the theme, and the scripts that apply saved
 * preferences before the first paint. The app's sidebar and top bar are in
 * app/(app)/layout.tsx; the landing and legal pages' header and footer are in
 * app/(marketing)/layout.tsx.
 */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      // The inline theme script adds `.dark` / color-scheme before React hydrates.
      suppressHydrationWarning
    >
      <head>
        <InlineScript html={themeScript} />
        {/* The remembered sidebar / file pane layout, applied before first paint. */}
        <InlineScript html={layoutScript} />
        {/* The text size and font from Settings (they apply inside the app only, see globals.css). */}
        <InlineScript html={appearanceScript} />
      </head>
      <body className="min-h-full font-sans">
        <ThemeProvider>{children}</ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
