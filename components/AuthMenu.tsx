"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useAccountStatus } from "@/lib/account-status";
import { AFTER_LOGIN } from "@/lib/auth";
import { initials } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { displayName, useAuth } from "./AuthProvider";

const MENU_ITEMS = [
  { href: "/profile", label: "Profile" },
  { href: "/profile#uploads", label: "My uploads" },
  // The landing page is a heavy one: not preloaded just because the menu is open.
  { href: "/", label: "Landing page", prefetch: false },
] as const;

export default function AuthMenu() {
  const { auth } = useAuth();

  if (auth.status === "loading") {
    return <div className="h-9 w-9 animate-pulse rounded-full bg-subtle" aria-hidden="true" />;
  }
  if (auth.status === "signedOut") return <SignedOutLinks />;
  return <Signed auth={auth} />;
}

function Signed({ auth }: { auth: Extract<ReturnType<typeof useAuth>["auth"], { status: "signedIn" }> }) {
  const account = useAccountStatus(auth.user.id);
  return <AvatarMenu name={displayName(auth)} email={auth.user.email ?? ""} isAdmin={!!account?.isAdmin} />;
}

function SignedOutLinks() {
  const pathname = usePathname();
  // Come back here after logging in (but not to another auth page).
  const next = pathname && !/^\/(login|signup|forgot-password|reset-password)/.test(pathname) ? pathname : AFTER_LOGIN;
  const query = next !== AFTER_LOGIN ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <div className="flex items-center gap-1">
      <Link
        href={`/login${query}`}
        className="btn-ghost"
      >
        Log in
      </Link>
      <Link
        href={`/signup${query}`}
        className="topbar-signup btn-primary hidden px-4 py-1.5 @min-[23rem]:inline-flex md:inline-flex"
      >
        Sign up
      </Link>
    </div>
  );
}

function AvatarMenu({ name, email, isAdmin }: { name: string; email: string; isAdmin: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close on outside click; Escape returns focus to the button.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node) && !buttonRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Arrow keys move between items.
  function onMenuKeyDown(e: React.KeyboardEvent) {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") items[(i + 1) % items.length]?.focus();
    else if (e.key === "ArrowUp") items[(i - 1 + items.length) % items.length]?.focus();
    else if (e.key === "Home") items[0]?.focus();
    else if (e.key === "End") items[items.length - 1]?.focus();
    else if (e.key === "Tab") setOpen(false);
    else return;
    if (e.key !== "Tab") e.preventDefault();
  }

  async function signOut() {
    setSigningOut(true);
    await createClient().auth.signOut();
    setOpen(false);
    setSigningOut(false);
    router.push("/");
    router.refresh();
  }

  const itemClass =
    "block w-full rounded-full px-3.5 py-2 text-left text-sm hover:bg-subtle focus:bg-subtle focus-visible:outline-offset-0";

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Account menu for ${name}`}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className="grid h-9 w-9 place-items-center rounded-full bg-primary text-xs font-semibold text-on-primary transition-colors hover:bg-primary-hover"
      >
        {initials(name)}
      </button>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Account"
          onKeyDown={onMenuKeyDown}
          className="glass-float absolute right-0 top-11 z-30 w-60 rounded-3xl border border-border p-2"
        >
          <div className="border-b border-border px-3 pb-2 pt-1.5" role="none">
            <p className="truncate text-sm font-semibold text-foreground">{name}</p>
            <p className="truncate text-xs text-muted">{email}</p>
          </div>
          <div className="pt-1" role="none">
            {[...MENU_ITEMS, ...(isAdmin ? ([{ href: "/admin/reports", label: "Moderation" }, { href: "/admin/feedback", label: "Feedback" }] as const) : [])].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch={"prefetch" in item ? item.prefetch : undefined}
                role="menuitem"
                tabIndex={-1}
                onClick={() => setOpen(false)}
                className={`${itemClass} text-foreground`}
              >
                {item.label}
              </Link>
            ))}
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={signOut}
              disabled={signingOut}
              className={`${itemClass} text-danger`}
            >
              {signingOut ? "Logging out…" : "Log out"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
