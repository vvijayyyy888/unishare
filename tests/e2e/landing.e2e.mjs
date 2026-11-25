// The landing page (/), Browse's move to /browse, the footer and legal pages, the
// feature tour (reserved space, final frames, reduced motion, pausing, keyboard)
// and early access for Pro (pricing links, the API, the page after logging in).
// One temporary account, deleted afterwards.
import { BASE_URL as BASE, loadEnv, reporter } from "../support/env.mjs";
import { launchBrowser, watchErrors } from "../support/browser.mjs";
import { sessionCookie, testData } from "../support/fixtures.mjs";

loadEnv();
const { check, error, finish } = reporter();
const { makeUser, cleanup } = testData();
const pageErrors = [];

const clockState = (page) => page.evaluate(() => document.querySelector("[role=tab][aria-selected=true] span[aria-hidden]")?.getAnimations()[0]?.playState ?? "none");
const selectedTab = (page) => page.evaluate(() => [...document.querySelectorAll("[role=tab]")].findIndex((t) => t.getAttribute("aria-selected") === "true"));
/** The hero's state: chapter, the step label on the stage, its clock (the current chapter button's fill), running animations. */
const heroState = (page) =>
  page.evaluate(() => {
    const stage = document.querySelector("[data-hero-stage]");
    return {
      chapter: stage.dataset.chapter,
      live: stage.hasAttribute("data-live"),
      step: stage.querySelector(".hs-layer .hs-step")?.textContent ?? "",
      clock: stage.querySelector("button[aria-current='step'] span span")?.getAnimations()[0]?.playState ?? "none",
      running: stage.querySelector(".hs-box").getAnimations({ subtree: true }).filter((a) => a.playState === "running").length,
    };
  });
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
  check("logged out: / is the landing page", r.status === 200 && landingHtml.includes("<title>UniShare: share course materials") && landingHtml.includes('id="hero-title"') && landingHtml.includes('id="pricing"'), r.status);
  check("the landing page has a canonical URL, Open Graph and Twitter cards", /rel="canonical"/.test(landingHtml) && /property="og:image"/.test(landingHtml) && /name="twitter:card" content="summary_large_image"/.test(landingHtml));
  r = await fetch(`${BASE}/?q=stack&university=Sample`, { redirect: "manual" });
  check("old /?q=… links move permanently to /browse, query kept", r.status === 308 && (r.headers.get("location") ?? "").endsWith("/browse?q=stack&university=Sample"), `${r.status} ${r.headers.get("location")}`);
  r = await fetch(`${BASE}/?utm_source=newsletter`, { redirect: "manual" });
  check("other queries (utm_…) stay on the landing page", r.status === 200, r.status);

  const user = await makeUser("Landing test");
  const cookie = await sessionCookie(user);
  r = await fetch(`${BASE}/`, { headers: { cookie }, redirect: "manual" });
  check("logged in: / redirects to /browse", [302, 303, 307].includes(r.status) && (r.headers.get("location") ?? "").endsWith("/browse"), `${r.status} ${r.headers.get("location")}`);
  r = await fetch(`${BASE}/browse`);
  check("/browse works logged out, marked noindex", r.status === 200 && /name="robots" content="noindex, ?follow"/.test(await r.text()), r.status);
  r = await fetch(`${BASE}/sitemap.xml`);
  const sitemap = await r.text();
  check("sitemap: public pages only", r.ok && ["/rules", "/copyright", "/privacy", "/terms", "/licenses"].every((p) => sitemap.includes(`${p}</loc>`)) && !sitemap.includes("/browse"), sitemap.slice(0, 80));
  r = await fetch(`${BASE}/robots.txt`);
  const robots = await r.text();
  check("robots.txt: sitemap, private pages kept out", r.ok && robots.includes("Sitemap:") && robots.includes("Disallow: /upload") && !robots.includes("Disallow: /browse"), robots.slice(0, 80));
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
  const pricing = await desk.evaluate(() => ({
    free: document.querySelector("#pricing article:nth-of-type(1) a.btn-secondary")?.getAttribute("href"),
    pro: [...document.querySelectorAll("#pricing a")].find((a) => a.textContent === "Get early access")?.getAttribute("href"),
    login: [...document.querySelectorAll("#pricing a")].find((a) => a.textContent === "Log in")?.getAttribute("href"),
  }));
  check("pricing: Start free → /signup, Get early access → /signup?plan=pro, Log in → /login?plan=pro", pricing.free === "/signup" && pricing.pro === "/signup?plan=pro" && pricing.login === "/login?plan=pro", JSON.stringify(pricing));
  check("links into the app don't prefetch while you read (only on hover, touch or focus)", appPrefetches.length === 0, appPrefetches.join(", "));
  // The sections below the hero are drawn only when needed, so in-page links must still land exactly.
  await desk.locator("header a[href='/#pricing']:visible").first().click();
  const deskJump = await landedAt(desk, "#pricing");
  check("Pricing in the top bar lands on the section", Math.abs(deskJump - 64) <= 4, deskJump);

  // ---- The hero's story: drawn without JavaScript, keeps its space, chapters, pauses, keys ----
  const nojs = await (await browser.newContext({ viewport: { width: 1440, height: 800 }, javaScriptEnabled: false })).newPage();
  await nojs.goto(`${BASE}/`);
  const frame = await nojs.evaluate(() => {
    const box = document.querySelector("[data-hero-stage] .hs-box").getBoundingClientRect();
    const first = document.querySelector("[data-hero-stage] .hs-first");
    return {
      width: Math.round(box.width),
      ratio: box.width / box.height,
      shown: getComputedStyle(first).display !== "none",
      cards: first.querySelectorAll(".sc-card").length,
      sample: first.textContent.includes("Sample content"),
      bottoms: ["#hero-title", "section a.btn-primary", "section a.btn-secondary"].map((sel) => Math.round(document.querySelector(sel).getBoundingClientRect().bottom)),
    };
  });
  await nojs.context().close();
  check("hero: the first frame is drawn without JavaScript (about 720 px wide, 16:10, marked as sample)", frame.shown && frame.width >= 700 && Math.abs(frame.ratio - 1.6) < 0.02 && frame.cards === 4 && frame.sample, JSON.stringify(frame));
  check("hero: the headline and both buttons are visible without scrolling at 1440×800", frame.bottoms.every((b) => b <= 800), JSON.stringify(frame.bottoms));
  check("hero: the old product mockup is gone", !landingHtml.includes("lp-hero-mockup") && !landingHtml.includes("lp-hero-tab-pill"));

  const heroCtx = await browser.newContext({ viewport: { width: 1440, height: 800 } });
  await heroCtx.addInitScript(() => {
    window.__heroCls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__heroCls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  const hero = await heroCtx.newPage();
  watchErrors(hero, "hero", pageErrors);
  await hero.goto(`${BASE}/`);
  const stageHeight = () => hero.evaluate(() => document.querySelector("[data-hero-stage] .hs-box").getBoundingClientRect().height);
  const heightBefore = await stageHeight();
  await hero.mouse.move(2, 2);
  await hero.waitForSelector("[data-hero-stage][data-live]", { timeout: 20000 });
  await hero.waitForTimeout(600);
  const heightAfter = await stageHeight();
  const heroCls = await hero.evaluate(() => window.__heroCls);
  const playing = await heroState(hero);
  check("hero: the animation loads after the page and keeps the stage's height (no layout shift)", Math.abs(heightAfter - heightBefore) < 1 && heroCls < 0.01 && playing.chapter === "1" && playing.running > 0, `${heightBefore} → ${heightAfter}, CLS ${heroCls.toFixed(4)}, ${JSON.stringify(playing)}`);

  await hero.click("[data-hero-stage] button[aria-label^='Chapter 2:']");
  await hero.waitForTimeout(300);
  const at2 = await heroState(hero);
  await hero.click("[data-hero-stage] button[aria-label^='Chapter 3:']");
  await hero.waitForTimeout(300);
  const at3 = await heroState(hero);
  check("hero: the chapter buttons jump to their chapter", at2.chapter === "2" && at2.step === "2Save" && at3.chapter === "3" && at3.step === "3Generate", JSON.stringify([at2, at3]));

  await hero.mouse.move(2, 2);
  await hero.waitForTimeout(300);
  const clockFree = (await heroState(hero)).clock;
  const heroBox = await hero.locator("[data-hero-stage] .hs-box").boundingBox();
  await hero.mouse.move(heroBox.x + heroBox.width / 2, heroBox.y + heroBox.height / 2);
  await hero.waitForTimeout(400);
  const clockHover = (await heroState(hero)).clock;
  await hero.mouse.move(2, 2);
  await hero.waitForTimeout(400);
  const clockBack = (await heroState(hero)).clock;
  await hero.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await hero.waitForTimeout(400);
  const clockHidden = (await heroState(hero)).clock;
  await hero.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  check("hero: pauses while the pointer is over it and while the tab is hidden", clockFree === "running" && clockHover === "paused" && clockBack === "running" && clockHidden === "paused", `${clockFree} ${clockHover} ${clockBack} ${clockHidden}`);

  await hero.focus("[data-hero-stage] [role=region]");
  const pausedBefore = await hero.getAttribute("[data-hero-stage] button[aria-pressed]", "aria-pressed");
  await hero.keyboard.press(" ");
  await hero.waitForTimeout(200);
  const pausedAfter = await hero.getAttribute("[data-hero-stage] button[aria-pressed]", "aria-pressed");
  const chapterBefore = (await heroState(hero)).chapter;
  await hero.keyboard.press("ArrowRight");
  await hero.waitForTimeout(300);
  const chapterAfter = (await heroState(hero)).chapter;
  const scrolled = await hero.evaluate(() => scrollY);
  check("hero: with the stage focused, Space pauses or plays and the arrow keys change the chapter", pausedBefore !== pausedAfter && Number(chapterAfter) === (Number(chapterBefore) % 3) + 1 && scrolled === 0, `${pausedBefore} → ${pausedAfter}, chapter ${chapterBefore} → ${chapterAfter}, scrollY ${scrolled}`);
  await heroCtx.close();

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
  const skeleton = await calm.evaluate(() => ({ height: document.querySelector("[data-tour-stage]").getBoundingClientRect().height, loaded: !!document.querySelector("[data-tour-stage] [role=tablist]") }));
  await calm.locator("#tour").scrollIntoViewIfNeeded();
  await calm.waitForSelector("[data-tour-stage] [role=tablist]", { timeout: 30000 });
  await calm.waitForTimeout(600);
  const loadedHeight = await calm.evaluate(() => document.querySelector("[data-tour-stage]").getBoundingClientRect().height);
  check("the tour loads only when it comes near", !skeleton.loaded);
  check("the stage keeps its space when the tour loads", Math.abs(loadedHeight - skeleton.height) <= 2, `${skeleton.height} → ${loadedHeight}`);
  const heroCalm = await calm.evaluate(() => {
    const stage = document.querySelector("[data-hero-stage]");
    return {
      running: document.querySelector("#hero-title").closest("section").getAnimations({ subtree: true }).filter((a) => a.playState === "running").length,
      still: getComputedStyle(stage.querySelector(".hs-still")).display,
      first: getComputedStyle(stage.querySelector(".hs-first")).display,
      chapter: stage.dataset.chapter,
      play: !!stage.querySelector("button[aria-label='Pause the animation'], button[aria-label='Play the animation']"),
    };
  });
  check("reduced motion: the hero shows a still of its last chapter, plays nothing, has no Play button", heroCalm.running === 0 && heroCalm.still === "block" && heroCalm.first === "none" && heroCalm.chapter === "3" && !heroCalm.play, JSON.stringify(heroCalm));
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
  check("reduced motion: no Play button, Replay is there", (await calm.locator("button[aria-label='Pause the tour'], button[aria-label='Play the tour']").count()) === 0 && (await calm.locator("button[aria-label='Replay this example']").count()) === 1);
  await calm.click("button[aria-label='Replay this example']");
  await calm.waitForTimeout(400);
  const replaying = await calm.evaluate(() => document.querySelector("#tour-panel").getAnimations({ subtree: true }).filter((a) => a.playState === "running").length);
  check("reduced motion: Replay plays the scene once", replaying > 0, replaying);
  const cls = await calm.evaluate(() => window.__cls);
  check("no layout shift while loading and using the tour", cls < 0.02, cls.toFixed(4));
  await calm.evaluate(() => window.scrollTo(0, 0));
  await calm.mouse.move(2, 2);
  await calm.waitForTimeout(400);
  await calm.click("[data-hero-stage] button[aria-label='Replay the animation']");
  await calm.waitForSelector("[data-hero-stage][data-live]", { timeout: 20000 });
  await calm.mouse.move(2, 2);
  await calm.waitForTimeout(400);
  const replayStart = await heroState(calm);
  // Each chapter ends when its clock does: finish the clocks instead of waiting 16 s.
  for (let i = 0; i < 3; i++) {
    await calm.evaluate(() => document.querySelector("[data-hero-stage] button[aria-current='step'] span span")?.getAnimations()[0]?.finish());
    await calm.waitForTimeout(400);
  }
  const replayEnd = await heroState(calm);
  check("reduced motion: Replay plays the hero's story once, then shows the still again", replayStart.chapter === "1" && replayStart.running > 0 && replayEnd.chapter === "3" && replayEnd.running === 0, JSON.stringify([replayStart, replayEnd]));

  // ---- The tour, with motion: plays on, pauses for hover, off-screen and hidden tabs; keys ----
  const live = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  watchErrors(live, "motion", pageErrors);
  await live.goto(`${BASE}/`);
  await live.locator("#tour").scrollIntoViewIfNeeded();
  await live.waitForSelector("[data-tour-stage] [role=tablist]", { timeout: 30000 });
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
  await live.keyboard.press("ArrowRight");
  await live.waitForTimeout(200);
  const afterKey = await live.evaluate(() => ({ selected: [...document.querySelectorAll("[role=tab]")].findIndex((t) => t.getAttribute("aria-selected") === "true"), focused: document.activeElement?.getAttribute("aria-selected") }));
  check("arrow keys change the feature (and move focus with it)", afterKey.selected === (before + 1) % 10 && afterKey.focused === "true", JSON.stringify(afterKey));
  const pressedBefore = await live.getAttribute("button[aria-label$='the tour']", "aria-pressed");
  await live.keyboard.press(" ");
  await live.waitForTimeout(200);
  const pressedAfter = await live.getAttribute("button[aria-label$='the tour']", "aria-pressed");
  check("Space pauses or plays", pressedBefore !== pressedAfter, `${pressedBefore} → ${pressedAfter}`);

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
  const linkVisible = await phone.locator(`[id="${panelId}"] a[href='/#pricing']`).isVisible();
  await phone.keyboard.press("Escape");
  const closed = await menu.getAttribute("aria-expanded");
  const focusBack = await phone.evaluate(() => document.activeElement?.getAttribute("aria-controls") !== null);
  check("phone menu: opens with Enter, closes with Escape, focus returns", opened === "true" && linkVisible && closed === "false" && focusBack, `${opened} ${linkVisible} ${closed} ${focusBack}`);
  await menu.click();
  await phone.locator(`[id="${panelId}"] a[href='/#faq']`).click();
  const phoneJump = await landedAt(phone, "#faq");
  check("phone: FAQ in the menu lands on the section", Math.abs(phoneJump - 64) <= 4, phoneJump);
  const deep = await phone.context().newPage();
  watchErrors(deep, "link to a section", pageErrors);
  await deep.goto(`${BASE}/#pricing`);
  const deepJump = await landedAt(deep, "#pricing");
  check("opening /#pricing from elsewhere shows the section", Math.abs(deepJump - 64) <= 8, deepJump);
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

  // ---- Inside the app: links point to /browse; legal links in its footer ----
  const app = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  watchErrors(app, "app", pageErrors);
  await app.goto(`${BASE}/login`);
  await app.fill("#login-email", user.email);
  await app.fill("#login-password", user.password);
  await app.click("form button[type=submit]");
  await app.waitForURL(`${BASE}/browse`, { timeout: 30000 });
  check("after login: /browse", app.url() === `${BASE}/browse`, app.url());
  const appLinks = await app.evaluate(() => ({
    logo: document.querySelector("#app-sidebar a")?.getAttribute("href"),
    browse: [...document.querySelectorAll("#app-sidebar nav a")].find((a) => a.textContent?.includes("Browse"))?.getAttribute("href"),
    legal: ["/privacy", "/terms", "/rules", "/copyright"].every((h) => document.querySelector(`main ~ footer a[href='${h}']`)),
  }));
  check("the app's logo and Browse link go to /browse; its footer links the legal pages", appLinks.logo === "/browse" && appLinks.browse === "/browse" && appLinks.legal, JSON.stringify(appLinks));

  // ---- Early access for Pro ----
  const post = (c, body) => fetch(`${BASE}/api/plan-interest`, { method: "POST", headers: { "content-type": "application/json", cookie: c }, body });
  r = await post("", JSON.stringify({ plan: "pro" }));
  check("plan interest: logged out → 401", r.status === 401, r.status);
  r = await post(cookie, JSON.stringify({ plan: "gold" }));
  check("plan interest: an unknown plan → 400", r.status === 400, r.status);
  r = await post(cookie, JSON.stringify({ plan: "pro" }));
  const first = { status: r.status, body: await r.json() };
  if (first.status === 503 && first.body.code === "unavailable") {
    check("plan interest without the table: a friendly 503, not a crash (run add_plan_interest.sql)", typeof first.body.error === "string");
  } else {
    r = await post(cookie, JSON.stringify({ plan: "pro" }));
    check("plan interest: saved, and saving again is fine", first.status === 200 && r.status === 200, `${first.status} ${r.status}`);
  }
  const pro = await (await browser.newContext()).newPage();
  watchErrors(pro, "early access", pageErrors);
  await pro.goto(`${BASE}/login?plan=pro`);
  await pro.fill("#login-email", user.email);
  await pro.fill("#login-password", user.password);
  await pro.click("form button[type=submit]");
  await pro.waitForURL(/\/early-access\?plan=pro$/, { timeout: 30000 });
  await pro.waitForSelector("text=/You're on the list|We couldn't add you yet/", { timeout: 15000 });
  const outcome = await pro.locator("main section h1").textContent();
  check("Log in from the Pro block → early access: on the list, or an inline message", ["You're on the list", "We couldn't add you yet"].includes(outcome ?? ""), outcome);

  check("no errors in the pages", pageErrors.length === 0, pageErrors[0]);
} catch (err) {
  error(err);
} finally {
  await browser.close();
  const done = await cleanup();
  console.log(`Cleaned up: ${JSON.stringify(done)}`);
  finish();
}
