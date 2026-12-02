// The landing page's log in pop-up. Start free (top bar, hero, bottom banner) and the phone menu's Log in open it. It is a card
// in two halves: the form on the left, an empty gradient panel on the right (not drawn on phones). The page behind still scrolls
// while it is open; Esc, the X and a click on the dimmed area close it. The landing page's top bar has no separate Log in (the
// legal pages keep theirs). Without JavaScript the links go to their pages. No form is submitted and Google is not clicked.
// Needs only the running app.
import { BASE_URL as BASE, reporter } from "../support/env.mjs";
import { launchBrowser, watchErrors } from "../support/browser.mjs";

const { check, error, finish } = reporter();
const pageErrors = [];

async function open(browser, { width, height = 800, scheme = "light", reduced = true, js = true }) {
  const phone = width < 768;
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, javaScriptEnabled: js, ...(reduced ? { reducedMotion: "reduce" } : {}), ...(phone ? { isMobile: true, hasTouch: true } : {}) });
  const page = await context.newPage();
  watchErrors(page, `authdialog ${width}`, pageErrors);
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  if (js) await page.waitForFunction(() => window.__lpMotion === true, null, { timeout: 30000 });
  await page.waitForTimeout(300);
  return page;
}

const state = (page) =>
  page.evaluate(() => {
    const d = document.querySelector("dialog.lp-auth");
    if (!d) return { open: false };
    const r = d.getBoundingClientRect();
    const art = d.querySelector(".lp-auth-art");
    const close = d.querySelector(".lp-auth-close").getBoundingClientRect();
    const box = (el) => {
      const b = el.getBoundingClientRect();
      return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)];
    };
    return {
      open: d.open,
      url: location.pathname,
      title: d.querySelector(".lp-auth-title")?.textContent?.trim(),
      labelled: d.getAttribute("aria-labelledby") === d.querySelector(".lp-auth-title")?.id,
      email: !!d.querySelector("#login-email"),
      password: !!d.querySelector("#login-password"),
      submit: d.querySelector("button[type=submit]")?.textContent?.trim(),
      create: d.querySelector("a[href^='/signup']")?.textContent?.trim(),
      terms: [...d.querySelectorAll(".lp-auth-terms a")].map((a) => a.getAttribute("href")),
      box: box(d),
      inViewport: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
      art: { shown: getComputedStyle(art).display !== "none" && art.getBoundingClientRect().width > 0, empty: art.textContent.trim() === "" && art.children.length === 0, box: box(art) },
      close: { w: Math.round(close.width), h: Math.round(close.height) },
      focus: document.activeElement?.id || document.activeElement?.tagName,
      overflow: document.documentElement.scrollWidth - innerWidth,
      scrollY: Math.round(scrollY),
    };
  });
const isOpen = (page) => page.evaluate(() => !!document.querySelector("dialog.lp-auth[open]"));
const opened = (page) => page.waitForSelector("dialog.lp-auth[open]", { timeout: 20000 });
const barLinks = (page) => page.evaluate(() => [...document.querySelectorAll("header a")].filter((a) => a.getBoundingClientRect().width > 0).map((a) => `${a.textContent.trim()} -> ${a.getAttribute("href")}`));

const browser = await launchBrowser();
try {
  // ---- The top bar: no separate Log in on the landing page, Start free stays; the legal pages keep their Log in ----
  {
    const page = await open(browser, { width: 1280 });
    const bar = await barLinks(page);
    check("1280 px: the landing page's top bar has Start free and no separate Log in button", bar.includes("Start free -> /signup") && !bar.some((s) => s.includes("/login")), JSON.stringify(bar));
    await page.context().close();
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const legal = await context.newPage();
    watchErrors(legal, "authdialog legal", pageErrors);
    await legal.goto(`${BASE}/privacy`, { waitUntil: "load" });
    const links = await barLinks(legal);
    check("the legal pages keep their Log in button beside Start free", links.includes("Log in -> /login") && links.includes("Start free -> /signup"), JSON.stringify(links));
    await context.close();
  }

  // ---- Desktop: opening, the two halves, the page behind, closing ----
  {
    const page = await open(browser, { width: 1280 });
    await page.locator("header a[data-auth]:visible").click();
    await opened(page);
    await page.waitForTimeout(300);
    const s = await state(page);
    check("1280 px: Start free in the top bar opens the log in pop-up on the landing page (no navigation), labelled, with the email field ready to type in", s.open && s.url === "/" && s.labelled && s.title === "Log in to pick up where you left off" && s.focus === "login-email", JSON.stringify(s));
    check("1280 px: the pop-up has the email and password fields, a Log in button, a Create an account link to /signup and the terms and privacy links", s.email && s.password && s.submit === "Log in" && s.create === "Create an account" && JSON.stringify(s.terms) === JSON.stringify(["/terms", "/privacy"]), JSON.stringify(s));
    check("1280 px: two halves: the form on the left and an empty gradient panel on the right, the card fits the window, and the X is 44 px", s.art.shown && s.art.empty && s.art.box[0] > s.box[0] + s.box[2] / 2 - 20 && s.inViewport && s.box[2] <= 928 && s.close.w >= 44 && s.close.h >= 44 && s.overflow <= 0, JSON.stringify(s));
    // The page behind still scrolls: the wheel over the dimmed area moves it, and the pop-up stays open.
    await page.mouse.move(24, 420);
    await page.mouse.wheel(0, 700);
    await page.waitForTimeout(600);
    const after = await state(page);
    check("1280 px: the page behind still scrolls while the pop-up is open (wheel over the dimmed area), and the pop-up stays open", after.open && after.scrollY > s.scrollY + 100, `${s.scrollY} -> ${after.scrollY}`);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
    const focusBack = await page.evaluate(() => !!document.activeElement?.matches("header a[data-auth]"));
    check("1280 px: Esc closes it and the focus goes back to Start free", !(await isOpen(page)) && focusBack, String(focusBack));
    const hero = page.locator("main a[data-auth]").first();
    await hero.scrollIntoViewIfNeeded();
    await hero.click();
    await opened(page);
    await page.locator(".lp-auth-close").click();
    await page.waitForTimeout(250);
    const closedByX = !(await isOpen(page));
    await hero.click();
    await opened(page);
    await page.mouse.click(12, 12);
    await page.waitForTimeout(250);
    const closedByBackdrop = !(await isOpen(page));
    check("1280 px: the hero's Start free opens it too; the X closes it, and so does a click on the dimmed area", closedByX && closedByBackdrop, JSON.stringify({ closedByX, closedByBackdrop }));
    await page.context().close();
  }

  // ---- The bottom banner, in dark ----
  {
    const page = await open(browser, { width: 1280, scheme: "dark" });
    const cta = page.locator("section[aria-labelledby=cta-title] a[data-auth]");
    await cta.scrollIntoViewIfNeeded();
    await cta.click();
    await opened(page);
    const dark = await page.evaluate(() => {
      const d = document.querySelector("dialog.lp-auth");
      return { bg: getComputedStyle(d).backgroundColor, art: getComputedStyle(d.querySelector(".lp-auth-art")).backgroundImage !== "none" };
    });
    check("1280 px dark: the bottom banner's Start free opens it too, in the dark colours, with the gradient panel", dark.bg !== "rgb(255, 255, 255)" && dark.art, JSON.stringify(dark));
    await page.context().close();
  }

  // ---- Phone ----
  {
    const page = await open(browser, { width: 390, height: 844 });
    await page.locator("main a[data-auth]").first().tap();
    await opened(page);
    await page.waitForTimeout(300);
    const s = await state(page);
    check("390 px: the hero's Start free opens it as one column (the empty half is not drawn), inside the screen, with a 44 px X, the form and the terms, nothing sideways, and the keyboard not forced open", s.open && !s.art.shown && s.inViewport && s.box[2] >= 370 && s.close.w >= 44 && s.close.h >= 44 && s.email && s.password && s.terms.length === 2 && s.overflow <= 0 && s.focus !== "login-email", JSON.stringify(s));
    await page.locator(".lp-auth-close").tap();
    await page.waitForTimeout(250);
    await page.locator("header button[aria-controls]").tap();
    await page.locator("header .absolute a[data-auth]").tap();
    await opened(page);
    const expanded = await page.locator("header button[aria-controls]").getAttribute("aria-expanded");
    check("390 px: the menu's Log in opens it too, and the menu closes", (await isOpen(page)) && expanded === "false", String(expanded));
    await page.context().close();
  }

  // ---- Without JavaScript the links are links ----
  {
    const page = await open(browser, { width: 1280, js: false });
    await page.locator("header a[data-auth]:visible").click();
    await page.waitForURL(/\/signup/, { timeout: 30000 });
    check("without JavaScript, Start free goes to the sign up page as it always did", new URL(page.url()).pathname === "/signup", page.url());
    await page.context().close();
  }

  check("no errors in the pages", pageErrors.length === 0, pageErrors[0]);
} catch (err) {
  error(err);
} finally {
  await browser.close();
  finish();
}
