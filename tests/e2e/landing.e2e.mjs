// The landing page (/), Browse's move to /browse, the footer and legal pages, the
// feature tour (reserved space, final frames, reduced motion, pausing, keyboard)
// and the removed Pro plan (no Pricing section; old /early-access and ?plan=pro links
// still work). One temporary account, deleted afterwards.
import { BASE_URL as BASE, loadEnv, reporter } from "../support/env.mjs";
import { launchBrowser, watchErrors } from "../support/browser.mjs";
import { sessionCookie, testData } from "../support/fixtures.mjs";

loadEnv();
const { check, error, finish } = reporter();
const { makeUser, cleanup } = testData();
const pageErrors = [];

/** The interactive "See it up close" panel (the placeholder drawn by the server is inert). */
const LIVE = "[data-tour-stage] .tour-sheet:not([inert])";
const clockState = (page) => page.evaluate(() => document.querySelector("[role=tab][aria-selected=true] span[aria-hidden]")?.getAnimations()[0]?.playState ?? "none");
const selectedTab = (page) => page.evaluate(() => [...document.querySelectorAll("[role=tab]")].findIndex((t) => t.getAttribute("aria-selected") === "true"));
/** Once the address shows the section and scrolling has stopped: how far its top is from the top of the window. */
const landedAt = (page, selector) =>
  page.evaluate(async (sel) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 50 && location.hash !== sel; i++) await wait(100);
    // Stopped = no movement for a whole second (a long smooth scroll can stall briefly on a busy machine).
    let last = -1;
    for (let same = 0, i = 0; same < 8 && i < 120; i++) {
      await wait(125);
      if (scrollY === last) same++;
      else [same, last] = [0, scrollY];
    }
    return Math.round(document.querySelector(sel).getBoundingClientRect().top);
  }, selector);

const browser = await launchBrowser();
try {
  // ---- Routes and redirects ----
  let r = await fetch(`${BASE}/`, { redirect: "manual" });
  const landingHtml = await r.text();
  check("logged out: / is the landing page", r.status === 200 && landingHtml.includes("<title>UniShare: share course materials") && landingHtml.includes('id="hero-title"'), r.status);
  // UniShare is simply free for now: no Pricing section, no Pro, early-access, waitlist or coming-soon wording, no #pricing link.
  const pageText = landingHtml.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ");
  const proWords = pageText.match(/\bPro\b/) ?? pageText.match(/early[ -]access|coming soon|wait ?list|#pricing|plan=pro|\bpricing\b/i) ?? [];
  check("the landing page has no Pricing section and no Pro, early-access or coming-soon wording", !landingHtml.includes('id="pricing"') && proWords.length === 0, proWords[0]);
  check("FAQ: \"Is it free?\" says it is free to use right now", /Is it free\?[\s\S]{0,600}free to use right now/.test(pageText), "");
  check("the landing page has a canonical URL, Open Graph and Twitter cards", /rel="canonical"/.test(landingHtml) && /property="og:image"/.test(landingHtml) && /name="twitter:card" content="summary_large_image"/.test(landingHtml));
  r = await fetch(`${BASE}/?q=stack&university=Sample`, { redirect: "manual" });
  check("old /?q=… links move permanently to /browse, query kept", r.status === 308 && (r.headers.get("location") ?? "").endsWith("/browse?q=stack&university=Sample"), `${r.status} ${r.headers.get("location")}`);
  r = await fetch(`${BASE}/?utm_source=newsletter`, { redirect: "manual" });
  check("other queries (utm_…) stay on the landing page", r.status === 200, r.status);

  const user = await makeUser("Landing test");
  const cookie = await sessionCookie(user);
  r = await fetch(`${BASE}/`, { headers: { cookie }, redirect: "manual" });
  check("logged in: / is still the landing page", r.status === 200 && (await r.text()).includes('id="hero-title"'), r.status);
  r = await fetch(`${BASE}/home`, { redirect: "manual" });
  check("logged out: /home asks to log in, then comes back", [302, 303, 307].includes(r.status) && (r.headers.get("location") ?? "").endsWith("/login?next=%2Fhome"), `${r.status} ${r.headers.get("location")}`);
  r = await fetch(`${BASE}/browse`);
  check("/browse works logged out, marked noindex", r.status === 200 && /name="robots" content="noindex, ?follow"/.test(await r.text()), r.status);
  r = await fetch(`${BASE}/sitemap.xml`);
  const sitemap = await r.text();
  check("sitemap: public pages only, no pricing or early-access page", r.ok && ["/rules", "/copyright", "/privacy", "/terms", "/licenses"].every((p) => sitemap.includes(`${p}</loc>`)) && !sitemap.includes("/browse") && !/pricing|early-access/.test(sitemap), sitemap.slice(0, 80));
  r = await fetch(`${BASE}/robots.txt`);
  const robots = await r.text();
  check("robots.txt: sitemap, private pages kept out, the old early-access page not listed", r.ok && robots.includes("Sitemap:") && robots.includes("Disallow: /upload") && !robots.includes("Disallow: /browse") && !robots.includes("early-access"), robots.slice(0, 80));
  // The share images' addresses (Next.js adds a suffix inside route groups).
  const imageUrls = [/property="og:image" content="([^"]+)"/, /name="twitter:image" content="([^"]+)"/].map((re) => landingHtml.match(re)?.[1]?.replaceAll("&amp;", "&"));
  const images = await Promise.all(imageUrls.map(async (u) => (u ? (await fetch(u)).headers.get("content-type") : null)));
  check("the share images are generated (PNG)", images.every((type) => (type ?? "").startsWith("image/png")), JSON.stringify(images));

  // ---- The landing page in a browser ----
  const desk = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  watchErrors(desk, "landing", pageErrors);
  const appPrefetches = [];
  desk.on("request", (req) => {
    const path = new URL(req.url()).pathname;
    if (req.headers()["next-router-prefetch"] && path !== "/") appPrefetches.push(path);
  });
  await desk.goto(`${BASE}/`);
  await desk.keyboard.press("Tab");
  const skip = await desk.evaluate(() => ({ text: document.activeElement?.textContent, href: document.activeElement?.getAttribute("href") }));
  check("the first Tab reaches the skip link", skip.text === "Skip to content" && skip.href === "#main", JSON.stringify(skip));
  const footerLinks = await desk.$$eval("footer a[href]", (links) => [...new Set(links.map((a) => a.getAttribute("href")))]);
  const bad = [];
  for (const href of footerLinks) {
    if (href.startsWith("mailto:")) continue;
    if (href.startsWith("/#")) {
      if (!(await desk.$(href.slice(1)))) bad.push(`${href} (no section)`);
      continue;
    }
    const res = await fetch(`${BASE}${href}`);
    if (res.status !== 200) bad.push(`${href} ${res.status}`);
  }
  check(`footer links return 200 (${footerLinks.length})`, footerLinks.length >= 10 && bad.length === 0, bad.join(", "));
  // Every in-page link (top bar and footer) has its section; none is left for the removed Pricing section.
  const navLinks = await desk.$$eval("header a[href^='/#'], footer a[href^='/#']", (links) => [...new Set(links.map((a) => a.getAttribute("href")))]);
  const missing = [];
  for (const href of navLinks) if (!(await desk.$(href.slice(1)))) missing.push(href);
  check("top bar and footer in-page links (Features, How it works, FAQ): each has its section, none points to Pricing", navLinks.length === 3 && missing.length === 0 && !navLinks.includes("/#pricing"), JSON.stringify({ navLinks, missing }));
  // "Start free" stays where it is accurate (signing up is free): the top bar, the hero and the final call to action.
  const startFree = await desk.evaluate(() => [...document.querySelectorAll("header a, main a")].filter((a) => a.textContent?.trim() === "Start free").map((a) => a.getAttribute("href")));
  check("Start free (top bar, hero, final call to action) leads to /signup, with no plan in the link", startFree.length === 3 && startFree.every((href) => href === "/signup"), JSON.stringify(startFree));
  check("links into the app don't prefetch while you read (only on hover, touch or focus)", appPrefetches.length === 0, appPrefetches.join(", "));
  // The sections below the hero are drawn only when needed, so in-page links must still land exactly.
  await desk.locator("header a[href='/#faq']:visible").first().click();
  const deskJump = await landedAt(desk, "#faq");
  check("FAQ in the top bar lands on the section", Math.abs(deskJump - 64) <= 4, deskJump);

  // ---- The hero is text only now (its checks are in hero.e2e.mjs): nothing of the old story or mockup is left ----
  check("hero: no animated story, stage or old product mockup in the page", !/data-hero-stage|hs-canvas|hs-box|lp-hero-mockup|lp-hero-tab-pill|Sample content/.test(landingHtml), "");

  // ---- The tour, with reduced motion: reserved space, final frames, nothing plays ----
  const calmCtx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  await calmCtx.addInitScript(() => {
    window.__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  const calm = await calmCtx.newPage();
  watchErrors(calm, "reduced motion", pageErrors);
  await calm.goto(`${BASE}/`);
  await calm.waitForTimeout(800);
  const skeleton = await calm.evaluate(() => ({ height: document.querySelector("[data-tour-stage]").getBoundingClientRect().height, loaded: !!document.querySelector("[data-tour-stage] .tour-sheet:not([inert]) [role=tablist]") }));
  await calm.locator("#tour").scrollIntoViewIfNeeded();
  await calm.waitForSelector(`${LIVE} [role=tablist]`, { timeout: 30000 });
  await calm.waitForTimeout(600);
  const loadedHeight = await calm.evaluate(() => document.querySelector("[data-tour-stage]").getBoundingClientRect().height);
  check("the tour loads only when it comes near", !skeleton.loaded);
  check("the stage keeps its space when the tour loads", Math.abs(loadedHeight - skeleton.height) <= 2, `${skeleton.height} → ${loadedHeight}`);
  const scenes = await calm.locator("[role=tab]").count();
  const notFinal = [];
  for (let i = 0; i < scenes; i++) {
    await calm.locator("[role=tab]").nth(i).click();
    await calm.waitForTimeout(350);
    const state = await calm.evaluate(() => {
      const anims = document.querySelector("#tour-panel").getAnimations({ subtree: true });
      const chips = [...document.querySelectorAll(".sc-steps > span")].map((s) => Number(getComputedStyle(s).opacity));
      return { anims: anims.length, unfinished: anims.filter((a) => a.playState !== "finished").length, lastChip: chips.at(-1), others: Math.max(...chips.slice(0, -1)) };
    });
    if (state.anims === 0 || state.unfinished > 0 || state.lastChip !== 1 || state.others !== 0) notFinal.push(`${i}:${JSON.stringify(state)}`);
  }
  check(`every scene shows its final frame (${scenes} scenes)`, scenes === 10 && notFinal.length === 0, notFinal[0]);
  await calm.locator("[role=tab]").first().click();
  await calm.waitForTimeout(9000);
  const calmAfter = await calm.evaluate(() => ({ running: document.querySelector("#tour-panel").getAnimations({ subtree: true }).filter((a) => a.playState === "running").length }));
  check("reduced motion: nothing plays or moves on by itself", (await selectedTab(calm)) === 0 && calmAfter.running === 0, JSON.stringify(calmAfter));
  check("reduced motion: no Play or Pause button, Replay is there", (await calm.locator("button[aria-label='Pause autoplay']:visible, button[aria-label='Start autoplay']:visible").count()) === 0 && (await calm.locator("button[aria-label='Replay this example']:visible").count()) === 1);
  await calm.click("button[aria-label='Replay this example']:visible");
  await calm.waitForTimeout(400);
  const replaying = await calm.evaluate(() => document.querySelector("#tour-panel").getAnimations({ subtree: true }).filter((a) => a.playState === "running").length);
  check("reduced motion: Replay plays the scene once", replaying > 0, replaying);
  const cls = await calm.evaluate(() => window.__cls);
  check("no layout shift while loading and using the tour", cls < 0.02, cls.toFixed(4));
  // ---- The tour, with motion: plays on, pauses for hover, off-screen and hidden tabs; keys ----
  const live = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  watchErrors(live, "motion", pageErrors);
  await live.goto(`${BASE}/`);
  await live.locator("#tour").scrollIntoViewIfNeeded();
  await live.waitForSelector(`${LIVE} [role=tablist]`, { timeout: 30000 });
  await live.mouse.move(5, 5);
  await live.waitForFunction(() => document.querySelector("[role=tab][aria-selected=true]")?.id !== "tour-tab-browse", null, { timeout: 15000 }).catch(() => {});
  check("the tour moves on to the next feature by itself", (await selectedTab(live)) === 1, await selectedTab(live));
  const stage = await live.locator("#tour-panel").boundingBox();
  await live.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 3);
  await live.waitForTimeout(500);
  check("hovering the stage pauses it", (await clockState(live)) === "paused", await clockState(live));
  await live.mouse.move(5, 5);
  await live.waitForTimeout(400);
  check("…and leaving it plays on", (await clockState(live)) === "running", await clockState(live));
  await live.evaluate(() => window.scrollTo(0, 0));
  await live.waitForTimeout(600);
  check("scrolled away: paused", (await clockState(live)) === "paused", await clockState(live));
  await live.locator("#tour").scrollIntoViewIfNeeded();
  await live.waitForTimeout(600);
  await live.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await live.waitForTimeout(400);
  check("hidden tab: paused", (await clockState(live)) === "paused", await clockState(live));
  await live.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await live.locator("[role=tab][aria-selected=true]").focus();
  const before = await selectedTab(live);
  await live.keyboard.press("ArrowDown");
  await live.waitForTimeout(200);
  const afterKey = await live.evaluate(() => ({ selected: [...document.querySelectorAll("[role=tab]")].findIndex((t) => t.getAttribute("aria-selected") === "true"), focused: document.activeElement?.getAttribute("aria-selected") }));
  check("Down arrow changes the feature (and moves focus with it)", afterKey.selected === (before + 1) % 10 && afterKey.focused === "true", JSON.stringify(afterKey));
  // Choosing a feature turned autoplay off; the Play button turns it on again.
  const labelBefore = await live.locator("button[aria-label$='autoplay']:visible").getAttribute("aria-label");
  await live.locator("button[aria-label$='autoplay']:visible").click();
  const labelAfter = await live.locator("button[aria-label$='autoplay']:visible").getAttribute("aria-label");
  check("choosing a feature stops autoplay; the Play button turns it on again", labelBefore === "Start autoplay" && labelAfter === "Pause autoplay", `${labelBefore} → ${labelAfter}`);

  // ---- Phone width (360 px): no sideways scrolling; the menu works with the keyboard ----
  const phone = await (await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })).newPage();
  watchErrors(phone, "phone", pageErrors);
  await phone.goto(`${BASE}/`);
  await phone.waitForTimeout(800);
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("phone (360 px): no sideways scrolling", overflow <= 0, overflow);
  const menu = phone.locator("header button[aria-controls]");
  const panelId = await menu.getAttribute("aria-controls");
  await menu.focus();
  await phone.keyboard.press("Enter");
  const opened = await menu.getAttribute("aria-expanded");
  const linkVisible = await phone.locator(`[id="${panelId}"] a[href='/#faq']`).isVisible();
  const menuLinks = await phone.locator(`[id="${panelId}"] a[href^='/#']`).evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  await phone.keyboard.press("Escape");
  const closed = await menu.getAttribute("aria-expanded");
  const focusBack = await phone.evaluate(() => document.activeElement?.getAttribute("aria-controls") !== null);
  check("phone menu: opens with Enter, closes with Escape, focus returns", opened === "true" && linkVisible && closed === "false" && focusBack, `${opened} ${linkVisible} ${closed} ${focusBack}`);
  check("phone menu: Features, How it works and FAQ, no Pricing", JSON.stringify(menuLinks) === JSON.stringify(["/#features", "/#how-it-works", "/#faq"]), JSON.stringify(menuLinks));
  await menu.click();
  await phone.locator(`[id="${panelId}"] a[href='/#faq']`).click();
  const phoneJump = await landedAt(phone, "#faq");
  check("phone: FAQ in the menu lands on the section", Math.abs(phoneJump - 64) <= 4, phoneJump);
  const deep = await phone.context().newPage();
  watchErrors(deep, "link to a section", pageErrors);
  await deep.goto(`${BASE}/#faq`);
  const deepJump = await landedAt(deep, "#faq");
  check("opening /#faq from elsewhere shows the section", Math.abs(deepJump - 64) <= 8, deepJump);
  await deep.close();

  // ---- Legal pages ----
  const legal = await (await browser.newContext()).newPage();
  watchErrors(legal, "legal", pageErrors);
  const legalProblems = [];
  for (const path of ["/privacy", "/terms", "/licenses", "/rules", "/copyright"]) {
    const res = await legal.goto(`${BASE}${path}`);
    const text = await legal.locator("body").innerText();
    const draft = path === "/licenses" || text.includes("Draft for legal review, not legal advice");
    const slimFooter = (await legal.locator("footer a[href='/privacy']").count()) > 0;
    if (res.status() !== 200 || !draft || !slimFooter) legalProblems.push(`${path} ${res.status()} draft:${draft} footer:${slimFooter}`);
  }
  check("legal pages: 200, marked as drafts, slim footer", legalProblems.length === 0, legalProblems[0]);
  const licensesRows = await legal.goto(`${BASE}/licenses`).then(() => legal.locator("tbody tr").count());
  check("licenses lists the packages", licensesRows > 100, licensesRows);

  // ---- Inside the app: Home and Browse links; landing and legal links in its footer ----
  const app = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  watchErrors(app, "app", pageErrors);
  await app.goto(`${BASE}/login`);
  await app.fill("#login-email", user.email);
  await app.fill("#login-password", user.password);
  await app.click("form button[type=submit]");
  await app.waitForURL(`${BASE}/home`, { timeout: 30000 });
  check("after login: /home", app.url() === `${BASE}/home`, app.url());
  const appLinks = await app.evaluate(() => ({
    logo: document.querySelector("#app-sidebar a")?.getAttribute("href"),
    first: document.querySelector("#app-sidebar nav a")?.getAttribute("href"),
    browse: [...document.querySelectorAll("#app-sidebar nav a")].find((a) => a.textContent?.includes("Browse"))?.getAttribute("href"),
    footer: ["/", "/privacy", "/terms", "/rules", "/copyright"].every((h) => document.querySelector(`main ~ footer a[href='${h}']`)),
  }));
  check("the app's logo and first link go to /home, Browse to /browse; its footer links the landing and legal pages", appLinks.logo === "/home" && appLinks.first === "/home" && appLinks.browse === "/browse" && appLinks.footer, JSON.stringify(appLinks));
  await app.goto(`${BASE}/library`);
  await app.locator("#app-sidebar a").first().click();
  await app.waitForURL(`${BASE}/home`, { timeout: 30000 });
  check("signed in: clicking the app's logo goes Home", app.url() === `${BASE}/home`, app.url());

  // ---- Signed in, back on the landing page from the account menu ----
  await app.locator("button[aria-label^='Account menu']").click();
  await app.locator("[role=menu] a:has-text('Landing page')").click();
  await app.waitForSelector("#hero-title", { timeout: 30000 });
  await app.locator("header a:has-text('Open app'):visible").waitFor({ timeout: 30000 });
  check("signed in: the landing page offers Open app instead of Start free", !(await app.locator("header a:has-text('Start free')").isVisible()), app.url());
  await app.locator("header a:has-text('Open app'):visible").click();
  await app.waitForURL(`${BASE}/home`, { timeout: 30000 });
  check("Open app goes Home", app.url() === `${BASE}/home`, app.url());

  // ---- Signed out: the app's logo leads back to the landing page ----
  {
    const desktop = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    watchErrors(desktop, "app signed out", pageErrors);
    await desktop.goto(`${BASE}/browse`);
    await desktop.locator("#app-sidebar a").first().click();
    await desktop.waitForSelector("#hero-title", { timeout: 30000 });
    const fromSidebar = new URL(desktop.url()).pathname;
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
    watchErrors(phone, "app signed out phone", pageErrors);
    await phone.goto(`${BASE}/browse`);
    await phone.locator(".app-topbar-brand").tap();
    await phone.waitForSelector("#hero-title", { timeout: 30000 });
    const fromTopBar = new URL(phone.url()).pathname;
    await phone.goto(`${BASE}/browse`, { waitUntil: "load" });
    await phone.waitForTimeout(1500); // the menu button works once the page has hydrated
    await phone.locator("button[aria-label='Open menu']").tap();
    await phone.waitForSelector("dialog.drawer[open]", { timeout: 10000 });
    await phone.locator("dialog.drawer a").first().tap();
    await phone.waitForSelector("#hero-title", { timeout: 30000 });
    const fromMenu = new URL(phone.url()).pathname;
    check("signed out: the logo in Browse (sidebar, phone top bar, phone menu) goes back to the landing page", fromSidebar === "/" && fromTopBar === "/" && fromMenu === "/", JSON.stringify({ fromSidebar, fromTopBar, fromMenu }));
    await desktop.context().close();
    await phone.context().close();
  }


  // ---- The Pro plan is gone: old links keep working ----
  // /early-access moves to / for good (a next.config redirect, before any sign-in check), with or without a query.
  const to = (res) => { try { return new URL(res.headers.get("location") ?? "", BASE).pathname; } catch { return null; } };
  for (const [label, path, headers] of [["logged out", "/early-access", {}], ["with ?plan=pro", "/early-access?plan=pro", {}], ["logged in", "/early-access", { cookie }]]) {
    r = await fetch(`${BASE}${path}`, { headers, redirect: "manual" });
    check(`/early-access (${label}): a permanent redirect (308) to the landing page`, r.status === 308 && to(r) === "/", `${r.status} ${r.headers.get("location")}`);
  }
  r = await fetch(`${BASE}/early-access?plan=pro`);
  check("following /early-access?plan=pro ends on the landing page", r.status === 200 && (await r.text()).includes('id="hero-title"'), r.status);
  r = await fetch(`${BASE}/api/plan-interest`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ plan: "pro" }) });
  check("the plan-interest API is gone (404)", r.status === 404, r.status);
  // Old /signup?plan=pro and /login?plan=pro links: the normal pages (the query is ignored), and after logging in, the usual place.
  const oldLinks = await (await browser.newContext()).newPage();
  watchErrors(oldLinks, "old plan links", pageErrors);
  for (const [path, field, heading] of [["/signup?plan=pro", "#signup-email", /sign up|create/i], ["/login?plan=pro", "#login-email", /log in|welcome/i]]) {
    await oldLinks.goto(`${BASE}${path}`);
    await oldLinks.waitForSelector(field, { timeout: 30000 });
    const text = await oldLinks.locator("main h1").first().textContent();
    const body = await oldLinks.locator("main").innerText();
    check(`${path}: the normal page (no redirect, nothing about plans)`, oldLinks.url() === `${BASE}${path}` && heading.test(text ?? "") && !/\bPro\b/.test(body) && !/early.access|\bplans?\b/i.test(body), `${oldLinks.url()} ${text}`);
  }
  r = await fetch(`${BASE}/signup?plan=pro`, { headers: { cookie }, redirect: "manual" });
  check("logged in: /signup?plan=pro goes to /home (not to an early-access page)", [302, 303, 307].includes(r.status) && to(r) === "/home", `${r.status} ${r.headers.get("location")}`);
  await oldLinks.goto(`${BASE}/login?plan=pro`);
  await oldLinks.fill("#login-email", user.email);
  await oldLinks.fill("#login-password", user.password);
  await oldLinks.click("form button[type=submit]");
  await oldLinks.waitForURL(`${BASE}/home`, { timeout: 30000 });
  check("log in from an old /login?plan=pro link: the usual place, /home", oldLinks.url() === `${BASE}/home`, oldLinks.url());

  check("no errors in the pages", pageErrors.length === 0, pageErrors[0]);
} catch (err) {
  error(err);
} finally {
  await browser.close();
  const done = await cleanup();
  console.log(`Cleaned up: ${JSON.stringify(done)}`);
  finish();
}
