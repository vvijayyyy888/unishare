"use client";

import { useSyncExternalStore } from "react";
import { hasSessionCookie } from "@/lib/session-hint";
import { useAuth } from "./AuthProvider";
import IntentLink from "./landing/IntentLink";
import Logo, { type LogoSize } from "./Logo";

const noSubscription = () => () => {};

/**
 * The UniShare logo in the app: to Home when signed in, to the landing page for visitors. Preloaded only on
 * intent. `compact` (the top bar) is the cap alone on a phone, and the cap with the name on wider screens.
 */
export default function BrandLink({ className, size, compact = false, onClick }: { className: string; size?: LogoSize; compact?: boolean; onClick?: () => void }) {
  const { auth } = useAuth();
  // While the session loads, the cookie says whether someone is probably signed in.
  const likely = useSyncExternalStore(noSubscription, hasSessionCookie, () => false);
  const signedIn = auth.status === "signedIn" || (auth.status === "loading" && likely);
  return (
    <IntentLink href={signedIn ? "/home" : "/"} onClick={onClick} className={className}>
      {compact ? (
        <>
          <Logo variant="mark" size={size} className="md:hidden" />
          <Logo size={size} className="max-md:hidden" />
        </>
      ) : (
        <Logo size={size} />
      )}
    </IntentLink>
  );
}
