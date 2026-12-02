"use client";

import { lazy, Suspense, useEffect, useRef, useState } from "react";

// The pop-up's code (its styles and the log in form too) is a separate chunk: fetched on the first
// click, or earlier when a visitor shows intent (the pointer on a trigger, or keyboard focus).
const load = () => import("./AuthDialog");
const AuthDialog = lazy(load);

const TRIGGER = "a[data-auth]";

/**
 * Opens the landing page's log in pop-up. A link marked data-auth (Start free, the phone menu's Log
 * in) opens it on a plain left click; with a modifier key, a middle click, or without JavaScript it
 * goes to its page as usual. The listener is on the capture phase so it runs before the link's own
 * handler, which would otherwise start the navigation first. When the pop-up closes the focus goes
 * back to the link that opened it.
 */
export default function AuthDialogHost() {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest<HTMLElement>(TRIGGER) : null;
      if (!link) return;
      e.preventDefault();
      opener.current = link;
      setOpen(true);
    };
    const warm = (e: Event) => {
      if (e.target instanceof Element && e.target.closest(TRIGGER)) void load();
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("pointerover", warm, { passive: true });
    document.addEventListener("focusin", warm);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("pointerover", warm);
      document.removeEventListener("focusin", warm);
    };
  }, []);

  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <AuthDialog
        onClose={() => {
          setOpen(false);
          opener.current?.focus();
        }}
      />
    </Suspense>
  );
}
