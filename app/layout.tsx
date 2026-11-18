import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import AuthProvider from "@/components/AuthProvider";
import InlineScript from "@/components/InlineScript";
import Sidebar from "@/components/Sidebar";
import TopBar from "@/components/TopBar";
import UploadManagerProvider from "@/components/UploadManager";
import ThemeProvider from "@/components/ThemeProvider";
import SidebarToggle from "@/components/SidebarToggle";
import { layoutScript } from "@/lib/layout-prefs";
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
  title: "UniShare",
  description: "Share study materials and learn from them with AI study tools.",
};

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
      </head>
      <body className="min-h-full font-sans">
        <ThemeProvider>
          <AuthProvider>
            <UploadManagerProvider>
              <SidebarToggle />
              <div className="flex min-h-screen">
                <Sidebar />
                <div className="flex min-w-0 flex-1 flex-col">
                  <TopBar />
                  {/* Pages that need the full width (the two-pane material view) mark themselves with data-wide. */}
                  <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-8 sm:py-12 has-[[data-wide]]:max-w-[110rem] has-[[data-wide]]:py-6 sm:has-[[data-wide]]:py-8">
                    {children}
                  </main>
                  <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-5 gap-y-1 px-4 py-6 text-xs text-muted sm:px-8">
                    <span>UniShare</span>
                    <Link href="/rules" className="hover:text-foreground hover:underline">
                      Community rules
                    </Link>
                    <Link href="/copyright" className="hover:text-foreground hover:underline">
                      Copyright &amp; takedowns
                    </Link>
                  </footer>
                </div>
              </div>
            </UploadManagerProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
