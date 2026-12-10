"use client";

import { useSyncExternalStore } from "react";
import { hasSessionCookie } from "@/lib/session-hint";
import { useAuth } from "./AuthProvider";
import IntentLink from "./landing/IntentLink";

const noSubscription = () => () => {};

/** The UniShare name in the app: to Home when signed in, to the landing page for visitors. Preloaded only on intent. */
export default function BrandLink({ className, onClick }: { className: string; onClick?: () => void }) {
  const { auth } = useAuth();
  // While the session loads, the cookie says whether someone is probably signed in.
  const likely = useSyncExternalStore(noSubscription, hasSessionCookie, () => false);
  const signedIn = auth.status === "signedIn" || (auth.status === "loading" && likely);
  return (
    <IntentLink href={signedIn ? "/home" : "/"} onClick={onClick} className={className}>
      UniShare
    </IntentLink>
  );
}
