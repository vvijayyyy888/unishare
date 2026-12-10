"use client";

import { useEffect, useState } from "react";
import { refreshAiUsage, resetTimeLabel, useAiUsage } from "@/lib/ai-usage";

/** "7 of 10 AI uses left today", from the usage route (a count in the database; never an AI call). */
export default function AiUses() {
  const [asked, setAsked] = useState(false);
  // Asked again on each visit, so it is right after studying or switching accounts.
  // Before useAiUsage, so that finds the request already made.
  useEffect(() => {
    let active = true;
    refreshAiUsage().then(() => active && setAsked(true));
    return () => {
      active = false;
    };
  }, []);
  const usage = useAiUsage();
  const known = usage?.limit !== undefined && usage.remaining !== undefined;

  return (
    // The height is kept while loading, so nothing below moves.
    <p className="mt-3 min-h-6 text-muted sm:min-h-7 sm:text-lg" aria-live="polite">
      {known ? (
        <>
          {usage.remaining} of {usage.limit} AI uses left today
          {usage.remaining === 0 && ` · resets ${resetTimeLabel(usage.resetsAt)}`}
        </>
      ) : (
        !asked && <span className="inline-block h-5 w-48 animate-pulse rounded bg-subtle align-middle" />
      )}
    </p>
  );
}
