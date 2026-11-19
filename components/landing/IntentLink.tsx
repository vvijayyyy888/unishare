"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * A link that prefetches its page only once someone shows intent: the pointer on
 * it, a touch, or keyboard focus (the hover-prefetch pattern from Next.js's
 * prefetching guide). Used on the public pages for links into the app: prefetched
 * as soon as they're on screen, those pages pulled in about 400 KB of the app's
 * code while a visitor was still reading, and the landing page was slow to respond.
 */
export default function IntentLink({ onPointerEnter, onTouchStart, onFocus, ...props }: ComponentProps<typeof Link>) {
  const [intent, setIntent] = useState(false);
  return (
    <Link
      {...props}
      prefetch={intent ? null : false}
      onPointerEnter={(e) => {
        setIntent(true);
        onPointerEnter?.(e);
      }}
      onTouchStart={(e) => {
        setIntent(true);
        onTouchStart?.(e);
      }}
      onFocus={(e) => {
        setIntent(true);
        onFocus?.(e);
      }}
    />
  );
}
