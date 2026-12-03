"use client";

import { useEffect, useRef } from "react";
import { announceSaved, setFont, setTextSize, useFont, useTextSize } from "@/lib/appearance";
import { cleanAppearance, DEFAULT_APPEARANCE, type Appearance } from "@/lib/settings";
import { useAuth } from "./AuthProvider";
import { useTheme } from "./ThemeProvider";

const key = (a: Appearance) => `${a.theme}|${a.textSize}|${a.font}`;

async function save(appearance: Appearance): Promise<boolean> {
  try {
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(appearance),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Keeps the appearance (theme, text size, font) in step with the signed-in account. On sign-in the
 * account's saved choices win and are applied here; an account with nothing saved yet takes this
 * device's. After that, every change (Settings, the top bar's theme switch, another tab) is saved
 * to the account. Signed out, choices stay on the device only. Renders nothing.
 */
export default function SettingsSync() {
  const { auth } = useAuth();
  const { theme, setTheme } = useTheme();
  const textSize = useTextSize();
  const font = useFont();
  const userId = auth.status === "signedIn" ? auth.user.id : null;
  // What the account holds, as far as we know: changes that differ from it get saved.
  const synced = useRef<{ userId: string; key: string } | null>(null);
  const current = useRef<Appearance>({ theme, textSize, font });
  // Declared first, so the effects below see this render's values.
  useEffect(() => {
    current.current = { theme, textSize, font };
  });

  useEffect(() => {
    synced.current = null;
    if (!userId) return;
    let gone = false;
    (async () => {
      let saved: Partial<Appearance> | null = null;
      try {
        const res = await fetch("/api/settings", { cache: "no-store" });
        if (!res.ok) return; // Not set up yet (the migration), or signed out meanwhile: keep the device's choices.
        const body = (await res.json()) as { settings: unknown };
        saved = body.settings === null ? null : cleanAppearance(body.settings);
      } catch {
        return;
      }
      if (gone) return;
      if (saved) {
        const next = { ...DEFAULT_APPEARANCE, ...saved };
        synced.current = { userId, key: key(next) };
        if (next.theme !== current.current.theme) setTheme(next.theme);
        if (next.textSize !== current.current.textSize) setTextSize(next.textSize);
        if (next.font !== current.current.font) setFont(next.font);
      } else {
        const here = current.current;
        if (await save(here)) synced.current = { userId, key: key(here) };
      }
    })();
    return () => {
      gone = true;
    };
  }, [userId, setTheme]);

  useEffect(() => {
    const now = { theme, textSize, font };
    if (!userId || !synced.current || synced.current.userId !== userId || synced.current.key === key(now)) return;
    const timer = window.setTimeout(async () => {
      const ok = await save(now);
      if (ok && synced.current?.userId === userId) synced.current = { userId, key: key(now) };
      announceSaved(ok ? "account" : "error");
    }, 400);
    return () => window.clearTimeout(timer);
  }, [userId, theme, textSize, font]);

  return null;
}
