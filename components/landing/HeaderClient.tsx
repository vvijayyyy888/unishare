"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import ThemeToggle from "@/components/ThemeToggle";
import { hasSessionCookie } from "@/lib/session-hint";
import Icon from "./Icon";
import IntentLink from "./IntentLink";

/** The header's words (from lib/landing.ts, passed in by SiteHeader so this code ships without the page's text). */
export interface HeaderText {
  login: string;
  start: string;
  openApp: string;
  menu: string;
  closeMenu: string;
  theme: string;
  links: readonly { label: string; href: string }[];
}

// ---- Signed in? ----
// The page is static, so its HTML holds both sets of buttons and the browser checks
// the session after it loads. data-state says which set is seen (app/globals.css).
// They share one grid cell, so nothing moves when they swap.
type Session = "server" | "pending" | "in" | "out";

const noSubscription = () => () => {};

function useSession(): Session {
  // Without the cookie nobody is signed in, and supabase-js isn't even fetched.
  const cookie = useSyncExternalStore(noSubscription, () => (hasSessionCookie() ? "yes" : "no"), () => "server");
  const [checked, setChecked] = useState<"in" | "out" | null>(null);
  useEffect(() => {
    if (!hasSessionCookie()) return;
    let active = true;
    import("@/lib/supabase/client")
      .then(({ createClient }) => createClient().auth.getSession())
      .then(({ data }) => active && setChecked(data.session ? "in" : "out"))
      .catch(() => active && setChecked("out"));
    return () => {
      active = false;
    };
  }, [cookie]);
  if (cookie === "server") return "server";
  return cookie === "no" ? "out" : (checked ?? "pending");
}

/**
 * Log in and Start free, or Open app for someone signed in. On the landing page there is no separate Log in
 * button: Start free (marked data-auth) opens the log in pop-up there (AuthDialogHost). The other pages keep
 * both buttons, and without JavaScript the link goes to its page.
 */
export function HeaderAuth({ t }: { t: HeaderText }) {
  const session = useSession();
  const onLanding = usePathname() === "/";
  return (
    <div className="header-auth grid items-center justify-items-end" data-state={session}>
      <div className="header-auth-out col-start-1 row-start-1 flex items-center gap-1.5">
        {!onLanding && (
          <IntentLink href="/login" className="btn-ghost hidden md:inline-flex">
            {t.login}
          </IntentLink>
        )}
        <IntentLink href="/signup" className="btn-primary max-md:min-h-11" data-magnetic="" data-auth="login">
          {t.start}
        </IntentLink>
      </div>
      <IntentLink href="/home" className="header-auth-in btn-primary col-start-1 row-start-1 max-md:min-h-11" data-magnetic="">
        {t.openApp}
      </IntentLink>
    </div>
  );
}

// ---- Phone menu ----

export function HeaderMenu({ t }: { t: HeaderText }) {
  const [open, setOpen] = useState(false);
  const session = useSession();
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="grid h-11 w-11 place-items-center rounded-full hover:bg-subtle"
      >
        <Icon name={open ? "close" : "menu"} />
        <span className="sr-only">{open ? t.closeMenu : t.menu}</span>
      </button>
      <div
        ref={panelRef}
        id={panelId}
        hidden={!open}
        className="absolute inset-x-0 top-full border-b border-border bg-background px-4 pb-5 pt-2 shadow-sm"
      >
        {/* The colour theme comes first: the top bar has no room for three 44px buttons on a phone. */}
        <div className="lp-menu-theme flex items-center justify-between gap-3 border-b border-border pb-3 pt-1">
          <span className="text-sm font-medium text-muted">{t.theme}</span>
          <ThemeToggle />
        </div>
        <nav aria-label="Main" className="mt-2">
          <ul className="space-y-1">
            {t.links.map((link) => (
              <li key={link.href}>
                <Link href={link.href} onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2.5 text-base font-medium hover:bg-subtle">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="header-auth mt-3 grid border-t border-border pt-4" data-state={session}>
          <IntentLink href="/login" data-auth="login" onClick={() => setOpen(false)} className="header-auth-out btn-secondary col-start-1 row-start-1 min-h-11 w-full">
            {t.login}
          </IntentLink>
          <IntentLink href="/home" onClick={() => setOpen(false)} className="header-auth-in btn-primary col-start-1 row-start-1 min-h-11 w-full">
            {t.openApp}
          </IntentLink>
        </div>
      </div>
    </div>
  );
}

// ---- Translucent bar after scrolling ----

/** A marker at the top of the page: once it scrolls out of view, the header gets data-scrolled. */
export function ScrollWatcher({ headerId }: { headerId: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const marker = ref.current;
    const header = document.getElementById(headerId);
    if (!marker || !header || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => header.toggleAttribute("data-scrolled", !entry.isIntersecting));
    observer.observe(marker);
    return () => observer.disconnect();
  }, [headerId]);
  return <div ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-6" />;
}
