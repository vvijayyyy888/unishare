"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { hasSessionCookie } from "@/lib/session-hint";

const noSubscription = () => () => {};

/**
 * Is there a page of ours behind this one in the tab? Where the browser can't tell (no Navigation
 * API), any earlier history entry counts, as it does for the browser's own Back button.
 */
function canGoBack() {
  const { navigation } = window as Window & { navigation?: { canGoBack: boolean } };
  return navigation ? navigation.canGoBack : window.history.length > 1;
}

/**
 * An arrow that goes back to the page you came from. When there is none (a shared link, a new tab,
 * a visit from another site), it goes to `href` instead.
 */
export default function BackLink({ href, className = "" }: { href: string; className?: string }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      prefetch={false}
      aria-label="Back"
      title="Back"
      onClick={(e) => {
        // With a modifier key it opens `href` in a new tab or window, as any link does.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !canGoBack()) return;
        e.preventDefault();
        router.back();
      }}
      className={`grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-subtle hover:text-foreground max-md:h-11 max-md:w-11 ${className}`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M19 12H5m6-6-6 6 6 6" />
      </svg>
    </Link>
  );
}

/**
 * The arrow under the top bar, for every app page. Not on Home, where you start, nor on a material
 * page, which has its own in its header (MaterialDetail).
 */
export function PageBack() {
  const pathname = usePathname();
  const signedIn = useSyncExternalStore(noSubscription, hasSessionCookie, () => false);
  if (pathname === "/home" || pathname.startsWith("/materials/")) return null;
  return (
    <div data-back="" className="px-2 pt-2 sm:px-4">
      <BackLink href={signedIn ? "/home" : "/"} />
    </div>
  );
}
