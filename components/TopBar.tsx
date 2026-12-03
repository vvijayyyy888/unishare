import { Suspense } from "react";
import AuthMenu from "./AuthMenu";
import IntentLink from "./landing/IntentLink";
import MobileNav from "./MobileNav";
import ThemeToggle from "./ThemeToggle";

/**
 * Slim top bar: menu + wordmark on phones (and on wide screens while the
 * sidebar is closed, next to the fixed sidebar toggle); theme switch and
 * account on the right.
 */
export default function TopBar() {
  return (
    <header className="app-topbar @container sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-background/90 px-4 backdrop-blur sm:px-6">
      <MobileNav />
      {/* The landing page for visitors; proxy.ts sends signed-in users on to Browse. Preloaded only on intent. */}
      <IntentLink href="/" className="app-topbar-brand rounded-full text-lg font-bold tracking-tight md:hidden">
        UniShare
      </IntentLink>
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
