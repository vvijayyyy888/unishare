"use client";

import { useSyncExternalStore } from "react";
import { hasSessionCookie } from "@/lib/session-hint";
import { useAuth } from "./AuthProvider";
import IntentLink from "./landing/IntentLink";
import Logo, { type LogoSize } from "./Logo";

const noSubscription = () => () => {};

/** The UniShare logo in the app: to Home when signed in, to the landing page for visitors. Preloaded only on intent. */
export default function BrandLink({ className, size, onClick }: { className: string; size?: LogoSize; onClick?: () => void }) {
  const { auth } = useAuth();
  // While the session loads, the cookie says whether someone is probably signed in.
  const likely = useSyncExternalStore(noSubscription, hasSessionCookie, () => false);
  const signedIn = auth.status === "signedIn" || (auth.status === "loading" && likely);
  return (
    <IntentLink href={signedIn ? "/home" : "/"} onClick={onClick} className={className}>
      <Logo size={size} />
    </IntentLink>
  );
}
