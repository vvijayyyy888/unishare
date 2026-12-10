"use client";

import { useEffect, useId, useRef, useState } from "react";
import { setSidebarMode, sidebarMode, subscribeLayout, toggleSidebar, type SidebarMode } from "@/lib/layout-prefs";
import { useModKey, useSidebarMode } from "@/lib/use-layout";

/** Opens or closes the phone menu drawer (MobileNav listens). */
export const MENU_TOGGLE_EVENT = "unishare:toggle-menu";

const WIDE = "(min-width: 768px)";

const MODES: { mode: SidebarMode; label: string }[] = [
  { mode: "expanded", label: "Expanded" },
  { mode: "collapsed", label: "Collapsed" },
  { mode: "hover", label: "Expand on hover" },
];

/** How long the mouse rests on the rail before it opens, and is away before it closes (ms). */
const OPEN_AFTER = 80;
const CLOSE_AFTER = 150;

/**
 * The main sidebar's control on wide screens: Expanded, Collapsed (a rail of icons) or Expand on
 * hover. Fixed at the top-left, so it stays in the same spot whether the sidebar is open (it sits
 * in the sidebar's header) or collapsed (at the top of the rail). Ctrl+B / ⌘B opens or collapses
 * the sidebar; on phones the same keys open the menu drawer.
 */
export default function SidebarToggle() {
  const mode = useSidebarMode();
  const mod = useModKey();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useHoverExpand(rootRef, setOpen);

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

  // Close on outside click; Escape returns focus to the button.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Arrow keys move between the choices.
  function onMenuKeyDown(e: React.KeyboardEvent) {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") items[(i + 1) % items.length]?.focus();
    else if (e.key === "ArrowUp") items[(i - 1 + items.length) % items.length]?.focus();
    else if (e.key === "Home") items[0]?.focus();
    else if (e.key === "End") items[items.length - 1]?.focus();
    else if (e.key === "Tab") return setOpen(false);
    else return;
    e.preventDefault();
  }

  function choose(next: SidebarMode) {
    setSidebarMode(next);
    setOpen(false);
    buttonRef.current?.focus();
  }

  return (
    <div ref={rootRef} className="group fixed left-3 top-2.5 z-30 hidden md:block">
      <button
        ref={buttonRef}
        type="button"
        aria-label="Sidebar control"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-keyshortcuts="Control+B Meta+B"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowDown" || open) return;
          e.preventDefault();
          setOpen(true);
        }}
        className="grid h-9 w-9 place-items-center rounded-full text-muted outline-none hover:bg-subtle hover:text-foreground focus-visible:ring-2 focus-visible:ring-focus"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
          <path d="M9.5 4.5v15" strokeDasharray="2.2 2.6" />
        </svg>
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Sidebar control"
          onKeyDown={onMenuKeyDown}
          className="glass-float absolute left-0 top-full mt-1.5 w-52 rounded-3xl border border-border p-2"
        >
          <p role="none" className="px-3.5 pb-1.5 pt-1 text-xs font-medium text-muted">
            Sidebar control
          </p>
          {MODES.map((m) => (
            <button
              key={m.mode}
              type="button"
              role="menuitemradio"
              aria-checked={mode === m.mode}
              tabIndex={-1}
              onClick={() => choose(m.mode)}
              className="flex w-full items-center gap-2.5 rounded-full px-3.5 py-2 text-left text-sm text-foreground hover:bg-subtle focus:bg-subtle focus-visible:outline-offset-0"
            >
              <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${mode === m.mode ? "bg-primary" : ""}`} />
              {m.label}
            </button>
          ))}
        </div>
      ) : (
        <Tooltip>
          Sidebar control <Kbd>{mod}</Kbd>
          <Kbd>B</Kbd>
        </Tooltip>
      )}
    </div>
  );
}

/**
 * With "Expand on hover", the rail opens over the page (data-expanded on the <aside>, styled in
 * globals.css) while the mouse or the keyboard is in it. Closing it also closes the menu.
 */
function useHoverExpand(control: React.RefObject<HTMLElement | null>, setMenuOpen: (open: boolean) => void) {
  useEffect(() => {
    const rail = document.getElementById("app-sidebar");
    if (!rail || !control.current) return;
    // The control is fixed over the rail's header, so it and its menu count as part of the rail.
    const parts: Element[] = [rail, control.current];
    const inside = (node: EventTarget | null) => node instanceof Node && parts.some((part) => part.contains(node));
    const mouseIn = () => parts.some((part) => part.matches(":hover"));
    const keyboardIn = () => parts.some((part) => part.querySelector(":focus-visible"));

    let timer: ReturnType<typeof setTimeout> | undefined;
    let touch = false;
    const set = (wanted: boolean) => {
      if (!wanted && rail.hasAttribute("data-expanded")) setMenuOpen(false);
      rail.toggleAttribute("data-expanded", wanted && sidebarMode() === "hover");
    };
    const later = (wanted: boolean, delay: number) => {
      clearTimeout(timer);
      timer = setTimeout(set, delay, wanted);
    };

    // A finger can't hover: a tap on the rail goes where it points, and the menu expands it.
    const listeners: Record<string, (e: Event) => void> = {
      pointerdown: (e) => (touch = (e as PointerEvent).pointerType === "touch"),
      pointerenter: (e) => {
        if ((e as PointerEvent).pointerType !== "touch") later(true, OPEN_AFTER);
      },
      pointerleave: (e) => {
        if (!inside((e as PointerEvent).relatedTarget) && !keyboardIn()) later(false, CLOSE_AFTER);
      },
      focusin: (e) => {
        if ((e.target as Element).matches(":focus-visible")) later(true, 0);
      },
      focusout: (e) => {
        if (!inside((e as FocusEvent).relatedTarget) && !mouseIn()) later(false, 0);
      },
    };
    for (const part of parts) for (const [type, listener] of Object.entries(listeners)) part.addEventListener(type, listener);
    // Another choice takes effect at once.
    const unsubscribe = subscribeLayout(() => {
      clearTimeout(timer);
      set(!touch && (mouseIn() || keyboardIn()));
    });

    return () => {
      clearTimeout(timer);
      unsubscribe();
      for (const part of parts) for (const [type, listener] of Object.entries(listeners)) part.removeEventListener(type, listener);
      rail.removeAttribute("data-expanded");
    };
  }, [control, setMenuOpen]);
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
