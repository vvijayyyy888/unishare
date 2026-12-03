"use client";

import { Suspense, useEffect, useRef } from "react";
import IntentLink from "./landing/IntentLink";
import { SettingsNavItem, StaticSettingsNavItem } from "./SettingsLink";
import SidebarNav, { StaticSidebarNav } from "./SidebarNav";
import { MENU_TOGGLE_EVENT } from "./SidebarToggle";

/**
 * Phone-only hamburger that opens the sidebar as a drawer. Uses a modal
 * <dialog>, which traps focus, closes on Escape and restores focus for free.
 */
export default function MobileNav() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const close = () => dialogRef.current?.close();

  // If the window grows past the phone breakpoint while open, the drawer is hidden
  // by CSS but would still make the page inert, so close it.
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)");
    const onChange = () => desktop.matches && dialogRef.current?.close();
    desktop.addEventListener("change", onChange);
    return () => desktop.removeEventListener("change", onChange);
  }, []);

  // Ctrl+B / ⌘B on narrow screens opens or closes the drawer.
  useEffect(() => {
    const toggle = () => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (dialog.open) dialog.close();
      else dialog.showModal();
    };
    window.addEventListener(MENU_TOGGLE_EVENT, toggle);
    return () => window.removeEventListener(MENU_TOGGLE_EVENT, toggle);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        aria-label="Open menu"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+B Meta+B"
        className="-ml-1.5 grid h-9 w-9 place-items-center rounded-full outline-none hover:bg-subtle focus-visible:ring-2 focus-visible:ring-foreground md:hidden"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>

      <dialog
        ref={dialogRef}
        aria-label="Menu"
        // A click on the backdrop lands on the <dialog> element itself.
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        className="drawer m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r border-sidebar-border bg-sidebar p-0 text-foreground backdrop:bg-scrim/80 md:hidden"
      >
        {/* A column, so Settings sits at the bottom of the menu. */}
        <div className="flex h-full flex-col">
          <div className="flex h-14 items-center justify-between px-5">
            {/* The landing page for visitors; proxy.ts sends signed-in users on to Browse. Preloaded only on intent. */}
            <IntentLink href="/" onClick={close} className="rounded-full text-xl font-bold tracking-tight">
              UniShare
            </IntentLink>
            <button
              type="button"
              onClick={close}
              aria-label="Close menu"
              className="grid h-9 w-9 place-items-center rounded-full hover:bg-subtle"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <nav aria-label="Main" className="px-3 py-4">
            <Suspense fallback={<StaticSidebarNav onNavigate={close} />}>
              <SidebarNav onNavigate={close} />
            </Suspense>
          </nav>
          <div className="mt-auto border-t border-sidebar-border px-3 py-3">
            <Suspense fallback={<StaticSettingsNavItem onNavigate={close} />}>
              <SettingsNavItem onNavigate={close} />
            </Suspense>
          </div>
        </div>
      </dialog>
    </>
  );
}
