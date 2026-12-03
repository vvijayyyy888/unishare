"use client";

import { useEffect } from "react";
import { toggleSidebar } from "@/lib/layout-prefs";
import { useModKey, useSidebarOpen } from "@/lib/use-layout";

/** Opens or closes the phone menu drawer (MobileNav listens). */
export const MENU_TOGGLE_EVENT = "unishare:toggle-menu";

const WIDE = "(min-width: 768px)";

/**
 * The main sidebar's toggle on wide screens. Fixed at the top-left, so it
 * stays in the same spot whether the sidebar is open (it sits in the sidebar's
 * header) or collapsed to a rail of icons (it sits at the top of the rail).
 * Ctrl+B / ⌘B toggles it; on phones the same keys open the menu drawer.
 */
export default function SidebarToggle() {
  const open = useSidebarOpen();
  const mod = useModKey();
  const label = open ? "Collapse sidebar" : "Expand sidebar";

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

/**
 * A small tooltip under its control (or to its right), shown on hover and keyboard focus. `decorative`
 * when it only repeats the control's own name, so screen readers don't read the name twice.
 */
export function Tooltip({
  children,
  side = "bottom",
  className = "",
  decorative = false,
}: {
  children: React.ReactNode;
  side?: "bottom" | "right";
  className?: string;
  decorative?: boolean;
}) {
  return (
    <span
      role={decorative ? undefined : "tooltip"}
      aria-hidden={decorative || undefined}
      className={`pointer-events-none absolute z-50 flex items-center gap-1 whitespace-nowrap rounded-lg bg-foreground px-2 py-1 text-xs font-medium text-background opacity-0 shadow-lg transition-opacity delay-300 duration-150 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 group-has-[:focus-visible]:delay-0 ${
        side === "bottom" ? "left-0 top-full mt-1.5" : "left-full top-1/2 ml-2 -translate-y-1/2"
      } ${className}`}
    >
      {children}
    </span>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-background/30 px-1 font-sans text-[0.65rem] leading-4">{children}</kbd>;
}
