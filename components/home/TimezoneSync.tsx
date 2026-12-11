"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { dayInTimeZone } from "@/lib/activity";
import { saveTimeZone } from "@/lib/timezone-sync";

/**
 * Saves the browser's timezone to the account when it differs from the saved one (the first visit
 * to Home, or after moving), so the activity heatmap's days are the user's own. Renders nothing.
 */
export default function TimezoneSync({ saved }: { saved: string }) {
  const router = useRouter();
  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    let gone = false;
    saveTimeZone(here, saved, (timeZone) =>
      fetch("/api/settings/timezone", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ timeZone }) }),
    )
      .then((ok) => {
        const now = new Date();
        // The page was drawn for another date: draw it again.
        if (ok && !gone && dayInTimeZone(now, here) !== dayInTimeZone(now, saved)) router.refresh();
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [saved, router]);
  return null;
}
