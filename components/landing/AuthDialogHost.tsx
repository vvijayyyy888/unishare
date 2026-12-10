"use client";

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { hasSessionCookie } from "@/lib/session-hint";

// The pop-up's code (its styles and the log in form too) is a separate chunk: fetched when it first opens
// (on arrival or on a click), or earlier when a visitor shows intent (the pointer on a trigger, or keyboard focus).
const load = () => import("./AuthDialog");
const AuthDialog = lazy(load);

const TRIGGER = "a[data-auth]";
// Set once the pop-up has opened in this browser session, by itself or by a click: it does not open by itself again.
const SEEN = "unishare-auth-popup";
// How long after the page has loaded it greets a visitor, so the page is seen first.
const ARRIVAL_DELAY_MS = 1000;
// Then it waits this long at most to learn whether it has a Google button, before opening without the answer.
const READY_WAIT_MS = 2500;

function seen() {
  try {
    return sessionStorage.getItem(SEEN) === "1";
  } catch {
    return false;
  }
}

function remember() {
  try {
    sessionStorage.setItem(SEEN, "1");
  } catch {
    // Storage blocked: it may greet again on the next visit to this page.
  }
}

/**
 * Opens the landing page's log in pop-up: by itself a moment after a visitor arrives, once per browser
 * session, and from any link marked data-auth (Log in, in the top bar and the phone menu) on a plain left click;
 * with a modifier key, a middle click, or without JavaScript such a link
 * goes to its page as usual. The listener is on the capture phase so it runs before the link's own
 * handler, which would otherwise start the navigation first. When the pop-up closes the focus goes
 * back to the link that opened it. Someone signed in (the app links back here) gets no pop-up: it
 * never opens by itself, and a data-auth link just goes to its page, which sends them to Home.
 */
export default function AuthDialogHost() {
  const [open, setOpen] = useState<"arrival" | "click" | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  // On arrival: a moment after the page has loaded, unless the pop-up has been open in this session already. It first
  // learns whether it has a Google button, so it opens complete and nothing in it jumps.
  useEffect(() => {
    let timer = 0;
    let gone = false;
    const greet = () => {
      timer = window.setTimeout(() => {
        if (seen() || hasSessionCookie()) return;
        load()
          .then(async (dialog) => {
            await dialog.ready(READY_WAIT_MS);
            if (gone || seen()) return;
            remember();
            setOpen((o) => o ?? "arrival");
          })
          // The pop-up's code could not be fetched (offline, or a new version went live): no greeting; the links still work.
          .catch(() => {});
      }, ARRIVAL_DELAY_MS);
    };
    if (document.readyState === "complete") greet();
    else window.addEventListener("load", greet, { once: true });
    return () => {
      gone = true;
      window.removeEventListener("load", greet);
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest<HTMLElement>(TRIGGER) : null;
      if (!link || hasSessionCookie()) return;
      e.preventDefault();
      opener.current = link;
      remember();
      setOpen("click");
    };
    const warm = (e: Event) => {
      // Intent: fetch the code, and ask about Google, before the click.
      if (e.target instanceof Element && e.target.closest(TRIGGER)) load().then((dialog) => dialog.ready(0)).catch(() => {});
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
        arrival={open === "arrival"}
        onClose={() => {
          setOpen(null);
          opener.current?.focus();
          opener.current = null;
        }}
      />
    </Suspense>
  );
}
