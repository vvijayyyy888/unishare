// The browser for npm run test:e2e: an installed Edge or Chrome, through
// playwright-core (no browser download). Choose with E2E_BROWSER (msedge,
// chrome) or point E2E_BROWSER_PATH at a Chromium-based browser.
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

export function launchBrowser() {
  const executablePath = process.env.E2E_BROWSER_PATH;
  const channel = process.env.E2E_BROWSER ?? (process.platform === "win32" ? "msedge" : "chrome");
  return chromium.launch(executablePath ? { executablePath, headless: true } : { channel, headless: true });
}

/** Screenshots go to the system temp folder, never into the repo. */
export const SHOTS = join(tmpdir(), "unishare-e2e");
mkdirSync(SHOTS, { recursive: true });

/** Collect page errors and console errors (resource 404s aside) for a page. */
export function watchErrors(page, label, into) {
  page.on("pageerror", (e) => into.push(`${label}: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource|favicon/.test(m.text())) into.push(`${label} console: ${m.text().slice(0, 160)}`);
  });
}

/**
 * The card titles of a materials list (Browse, Books) once it has settled: not
 * loading or updating, and unchanged for `quietMs`. Browse updates the URL first
 * and re-renders the list a moment later, so reading right after the URL changes
 * could see the old list.
 */
export async function settledTitles(page, { quietMs = 700, timeout = 20000 } = {}) {
  const deadline = Date.now() + timeout;
  let last = null;
  let since = Date.now();
  while (Date.now() < deadline) {
    const snapshot = await page.evaluate(() => {
      const busy =
        !!document.querySelector('[role=status][aria-label^="Loading"], ul[aria-busy="true"]') || document.body.innerText.includes("Updating…");
      return busy ? null : JSON.stringify([...document.querySelectorAll("ul[aria-busy] article h3")].map((h) => h.textContent ?? ""));
    });
    if (snapshot !== null && snapshot === last) {
      if (Date.now() - since >= quietMs) return JSON.parse(snapshot);
    } else {
      last = snapshot;
      since = Date.now();
    }
    await page.waitForTimeout(100);
  }
  throw new Error("The materials list didn't settle");
}
