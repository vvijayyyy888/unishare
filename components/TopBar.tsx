import { Suspense } from "react";
import AuthMenu from "./AuthMenu";
import BrandLink from "./BrandLink";
import MobileNav from "./MobileNav";
import ThemeToggle from "./ThemeToggle";

/**
 * Slim top bar: menu + the cap on phones (and on wide screens while the
 * sidebar is closed, the logo next to the fixed sidebar toggle); theme switch
 * and account on the right.
 */
export default function TopBar() {
  return (
    <header className="app-topbar @container sticky top-0 z-20 flex h-14 items-center gap-2 glass-bar border-b border-border px-4 sm:px-6">
      <MobileNav />
      <BrandLink size="md" compact className="app-topbar-brand rounded-full md:hidden" />
      <div className="ml-auto flex items-center gap-2">
        {/* On a narrow phone with another text size or font it steps aside (app/globals.css); it is also in Settings. */}
        <div className="topbar-theme contents">
          <ThemeToggle />
        </div>
        <Suspense fallback={<div className="h-9 w-9" aria-hidden="true" />}>
          <AuthMenu />
        </Suspense>
      </div>
    </header>
  );
}
