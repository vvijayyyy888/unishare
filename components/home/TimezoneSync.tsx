"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { dayInTimeZone } from "@/lib/activity";

/**
 * Saves the browser's timezone to the account when it differs from the saved one (the first visit
 * to Home, or after moving), so the activity heatmap's days are the user's own. Renders nothing.
 */
export default function TimezoneSync({ saved }: { saved: string }) {
  const router = useRouter();
  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!here || here === saved) return;
    let gone = false;
    fetch("/api/settings/timezone", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ timeZone: here }) })
      .then((res) => {
        const now = new Date();
        // The page was drawn for another date: draw it again.
        if (res.ok && !gone && dayInTimeZone(now, here) !== dayInTimeZone(now, saved)) router.refresh();
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [saved, router]);
  return null;
}
