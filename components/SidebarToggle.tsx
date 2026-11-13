"use client";

import { useEffect } from "react";
import { setSidebarOpen, toggleSidebar } from "@/lib/layout-prefs";
import { useModKey, useSidebarOpen } from "@/lib/use-layout";

/** Opens or closes the phone menu drawer (MobileNav listens). */
export const MENU_TOGGLE_EVENT = "unishare:toggle-menu";

const WIDE = "(min-width: 768px)";

/**
 * The main sidebar's toggle on wide screens. Fixed at the top-left, so it
 * stays in the same spot whether the sidebar is open (it sits in the sidebar's
 * header) or closed (at the far left of the top bar). Ctrl+B / ⌘B toggles it;
 * on phones the same keys open the menu drawer. With the sidebar closed,
 * hovering the left screen edge shows a small button to bring it back.
 */
export default function SidebarToggle() {
  const open = useSidebarOpen();
  const mod = useModKey();
  const label = open ? "Hide sidebar" : "Show sidebar";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "KeyB" || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      if (window.matchMedia(WIDE).matches) toggleSidebar();
      else window.dispatchEvent(new Event(MENU_TOGGLE_EVENT));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <div className="group fixed left-3 top-2.5 z-30 hidden md:block">
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={label}
          aria-expanded={open}
          aria-controls="app-sidebar"
          aria-keyshortcuts="Control+B Meta+B"
          className="grid h-9 w-9 place-items-center rounded-full text-muted outline-none hover:bg-subtle hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground"
        >
          <SidebarIcon open={open} />
        </button>
        <Tooltip>
          {label} <Kbd>{mod}</Kbd>
          <Kbd>B</Kbd>
        </Tooltip>
      </div>

      {/* Closed: a hover zone along the left edge reveals a small "show sidebar" button. */}
      <div aria-hidden="true" className="sidebar-peek group/peek fixed bottom-0 left-0 top-14 z-30 hidden w-3">
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setSidebarOpen(true)}
          title={`Show sidebar (${mod}+B)`}
          className="absolute left-0 top-1/2 grid h-14 w-6 -translate-x-full -translate-y-1/2 place-items-center rounded-r-xl border border-l-0 border-border bg-card text-muted opacity-0 shadow-md transition-[transform,opacity] duration-150 hover:text-foreground group-hover/peek:translate-x-0 group-hover/peek:opacity-100 motion-reduce:transition-opacity"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m9 6 6 6-6 6" />
          </svg>
        </button>
      </div>
    </>
  );
}

/** A "sidebar panel" icon: a window with its left column, filled when the sidebar is open. */
function SidebarIcon({ open }: { open: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M9.5 4.5v15" />
      {open && <path d="M5.8 8h1.5M5.8 11h1.5M5.8 14h1.5" />}
    </svg>
  );
}

/** A small tooltip under its button, shown on hover and keyboard focus. */
export function Tooltip({ children, side = "bottom" }: { children: React.ReactNode; side?: "bottom" | "right" }) {
  return (
    <span
      role="tooltip"
      className={`pointer-events-none absolute z-50 flex items-center gap-1 whitespace-nowrap rounded-lg bg-foreground px-2 py-1 text-xs font-medium text-background opacity-0 shadow-lg transition-opacity delay-300 duration-150 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 group-has-[:focus-visible]:delay-0 ${
        side === "bottom" ? "left-0 top-full mt-1.5" : "left-full top-1/2 ml-2 -translate-y-1/2"
      }`}
    >
      {children}
    </span>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-background/30 px-1 font-sans text-[0.65rem] leading-4">{children}</kbd>;
}
