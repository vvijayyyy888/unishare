import Link from "next/link";
import { Suspense } from "react";
import AuthProvider from "@/components/AuthProvider";
import { PageBack } from "@/components/BackLink";
import Logo from "@/components/Logo";
import SettingsSync from "@/components/SettingsSync";
import Sidebar from "@/components/Sidebar";
import SidebarToggle from "@/components/SidebarToggle";
import TopBar from "@/components/TopBar";
import UploadManagerProvider from "@/components/UploadManager";
import { appFontVariables } from "./fonts";

const FOOTER_LINKS: { href: string; label: string; prefetch?: false }[] = [
  // The landing page is a heavy one: not preloaded just because the footer is on screen.
  { href: "/", label: "Landing page", prefetch: false },
  { href: "/rules", label: "Community rules" },
  { href: "/copyright", label: "Copyright & takedowns" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/licenses", label: "Licenses" },
];

/**
 * The app: sidebar, top bar, the upload panel, and a small footer with the legal pages. Everything is
 * inside [data-app], where the text size and font from Settings apply (globals.css); its classes
 * define the fonts Settings offers.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-app="" className={`contents ${appFontVariables}`}>
    <AuthProvider>
      <SettingsSync />
      <UploadManagerProvider>
        <SidebarToggle />
        <div className="flex min-h-screen">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <TopBar />
            {/* usePathname suspends on dynamic routes under Cache Components */}
            <Suspense>
              <PageBack />
            </Suspense>
            {/* Pages that need the full width (the two-pane material view) mark themselves with data-wide. */}
            <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-8 sm:py-12 [[data-back]+&]:pt-2 has-[[data-wide]]:max-w-[110rem] has-[[data-wide]]:py-6 sm:has-[[data-wide]]:py-8">
              {children}
            </main>
            <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-5 gap-y-1 px-4 py-6 text-xs text-muted sm:px-8">
              <Logo size="xs" />
              {FOOTER_LINKS.map((l) => (
                <Link key={l.href} href={l.href} prefetch={l.prefetch} className="hover:text-foreground hover:underline">
                  {l.label}
                </Link>
              ))}
            </footer>
          </div>
        </div>
      </UploadManagerProvider>
    </AuthProvider>
    </div>
  );
}
