// Shared by the inline <head> script (server) and ThemeProvider (client).
// Kept free of "use client" so the server layout can import the plain values.

export type Theme = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "unishare-theme";

const DARK_QUERY = "(prefers-color-scheme: dark)";

export function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark" || value === "system";
}

/**
 * Toggle the `.dark` class and `color-scheme` on <html> for the given preference.
 * Transitions are off for that moment, so every colour changes at once instead of
 * some elements (buttons, links, the header) fading over on their own.
 */
export function applyTheme(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia(DARK_QUERY).matches);
  const root = document.documentElement;
  if (root.classList.contains("dark") === dark && root.style.colorScheme === (dark ? "dark" : "light")) return;
  const still = document.createElement("style");
  still.textContent = "*,*::before,*::after{transition:none!important}";
  document.head.appendChild(still);
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
  // Apply the new colours now, then let transitions back in.
  void window.getComputedStyle(document.body).color;
  requestAnimationFrame(() => requestAnimationFrame(() => still.remove()));
}

export function systemThemeQuery() {
  return window.matchMedia(DARK_QUERY);
}

/**
 * Runs synchronously in <head> before first paint, so the saved theme is applied
 * before any content renders. Mirrors `applyTheme` above.
 */
export const themeScript = `(function(){try{var t=null;try{t=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)})}catch(e){}var d=t==="dark"||(t!=="light"&&window.matchMedia(${JSON.stringify(
  DARK_QUERY,
)}).matches);var r=document.documentElement;r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light"}catch(e){}})()`;
