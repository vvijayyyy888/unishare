// The Features section of the landing page (/). From 768 px: the grid, unchanged (same cards,
// same columns, no scrolling, no dots, no extra tab stop). Under 768 px: one horizontal swipe
// row with scroll snap, cards of about 80% of the screen (84% under 360 px, at most 340 px),
// the next card peeking in, equal heights, a labelled focusable region the arrow keys move a
// card at a time, and a dot per card that follows the scroll and jumps to its card (instantly
// with reduced motion). The page never scrolls sideways. Needs only the running app.
import { BASE_URL as BASE, reporter } from "../support/env.mjs";
import { launchBrowser, watchErrors } from "../support/browser.mjs";

const { check, error, finish } = reporter();
const pageErrors = [];
const CARDS = 9;

async function open(browser, { width, height = 800, reduced = false }) {
  const phone = width < 768;
  const context = await browser.newContext({ viewport: { width, height }, ...(reduced ? { reducedMotion: "reduce" } : {}), ...(phone ? { isMobile: true, hasTouch: true } : {}) });
  const page = await context.newPage();
  watchErrors(page, `features ${width}`, pageErrors);
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  await page.evaluate(() => document.querySelector("#features h2").scrollIntoView({ block: "start", behavior: "instant" }));
  // The row's region and keys come with hydration (phones only).
  if (phone) await page.waitForFunction(() => document.querySelector(".lp-feat-scroller")?.getAttribute("role") === "region", null, { timeout: 30000 });
  await page.waitForTimeout(500);
  return page;
}

const measure = (page) =>
  page.evaluate(() => {
    const sc = document.querySelector(".lp-feat-scroller");
    const ul = sc.querySelector("ul");
    const cards = [...ul.children];
    const b = cards.map((c) => c.getBoundingClientRect());
    const dots = [...document.querySelectorAll(".lp-feat-dot")];
    const s = getComputedStyle(sc);
    return {
      display: getComputedStyle(ul).display,
      columns: getComputedStyle(ul).gridTemplateColumns.split(" ").filter(Boolean).length,
      cards: cards.length,
      overflowX: s.overflowX,
      snap: s.scrollSnapType,
      snapAlign: getComputedStyle(cards[0]).scrollSnapAlign,
      region: { role: sc.getAttribute("role"), label: sc.getAttribute("aria-label"), tab: sc.getAttribute("tabindex") },
      cardW: b[0].width,
      gap: b[1].left - b[0].right,
      first: b[0].left,
      gutter: parseFloat(getComputedStyle(sc.closest(".lp-pad")).paddingLeft),
      peeks: b[1].left < innerWidth - 8 && b[1].right > innerWidth,
      heights: new Set(b.map((x) => Math.round(x.height))).size,
      dotsShown: dots.filter((d) => d.getBoundingClientRect().width > 0).length,
      dotNames: dots.map((d) => d.getAttribute("aria-label")),
      dotBox: dots.map((d) => d.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => [r.width, r.height]),
      current: dots.findIndex((d) => d.hasAttribute("aria-current")),
      pageOverflow: document.documentElement.scrollWidth - innerWidth,
      clipped: [...ul.querySelectorAll("h3, p")].filter((el) => el.scrollWidth > el.clientWidth + 1).length,
    };
  });

const state = (page) =>
  page.evaluate(() => {
    const sc = document.querySelector(".lp-feat-scroller");
    const cards = sc.querySelectorAll("li");
    const step = cards[1].offsetLeft - cards[0].offsetLeft;
    return { left: sc.scrollLeft, step, at: sc.scrollLeft / step, current: [...document.querySelectorAll(".lp-feat-dot")].findIndex((d) => d.hasAttribute("aria-current")) };
  });

const cardLeft = (page, i) => page.evaluate((i) => document.querySelectorAll(".lp-feat-scroller li")[i].getBoundingClientRect().left, i);

const browser = await launchBrowser();
try {
  // ---- From 768 px: the grid as it was ----
  for (const [width, columns] of [[768, 2], [1024, 4], [1440, 4]]) {
    const page = await open(browser, { width });
    const m = await measure(page);
    check(`${width} px: the Features grid is unchanged: ${CARDS} cards in ${columns} columns, no scrolling, no dots, no region or extra tab stop`, m.display === "grid" && m.columns === columns && m.cards === CARDS && m.overflowX === "visible" && m.snap === "none" && m.dotsShown === 0 && m.region.role === null && m.region.tab === null && m.pageOverflow <= 0, JSON.stringify({ display: m.display, columns: m.columns, overflowX: m.overflowX, dots: m.dotsShown, region: m.region }));
    await page.context().close();
  }

  // ---- Under 768 px: one swipe row ----
  for (const width of [320, 360, 390, 430, 600, 700]) {
    const page = await open(browser, { width });
    const m = await measure(page);
    const share = width < 360 ? 0.84 : 0.8;
    const wantW = Math.min(340, share * width);
    check(`${width} px: the cards are one scroll-snap row (x mandatory, cards snap to their start), ${Math.round(share * 100)}% of the screen at most 340 px, 12 px apart, the first on the gutter, the next peeking in, all as tall`, m.display === "flex" && m.overflowX === "auto" && m.snap === "x mandatory" && m.snapAlign === "start" && Math.abs(m.cardW - wantW) < 1 && Math.abs(m.gap - 12) < 0.5 && Math.abs(m.first - m.gutter) < 0.5 && m.peeks && m.heights === 1 && m.clipped === 0, JSON.stringify({ cardW: m.cardW, wantW, gap: m.gap, first: m.first, gutter: m.gutter, peeks: m.peeks, heights: m.heights }));
    check(`${width} px: the row scrolls, the page doesn't`, m.pageOverflow <= 0, m.pageOverflow);
    check(`${width} px: the row is a focusable region "Features"; a dot per card, named "Go to feature n of 9", 24 px or more wide and 44 px tall, the first one current`, m.region.role === "region" && m.region.label === "Features" && m.region.tab === "0" && m.dotsShown === CARDS && m.dotNames[2] === "Go to feature 3 of 9" && m.dotBox.every(([w, h]) => w >= 24 && h >= 44) && m.current === 0, JSON.stringify({ region: m.region, dots: m.dotsShown, name: m.dotNames[2], box: m.dotBox[0], current: m.current }));
    if (width === 390) {
      // Swiping (a scroll that ends between two cards) snaps to a card, and the dots follow.
      await page.evaluate(() => { const sc = document.querySelector(".lp-feat-scroller"); const step = sc.querySelectorAll("li")[1].offsetLeft - sc.querySelectorAll("li")[0].offsetLeft; sc.scrollTo({ left: step * 3 + 40, behavior: "instant" }); });
      await page.waitForTimeout(800);
      const s = await state(page);
      check("390 px: a scroll that stops between cards snaps to one, and its dot becomes current", Math.abs(s.at - Math.round(s.at)) < 0.02 && s.current === Math.round(s.at), JSON.stringify({ at: s.at, current: s.current }));
      await page.evaluate(() => document.querySelector(".lp-feat-scroller").scrollTo({ left: 0, behavior: "instant" }));
      await page.waitForTimeout(500);
      // Keyboard: Right, Right, Left moves one card at a time; a visible focus ring.
      await page.focus(".lp-feat-scroller");
      const ring = await page.evaluate(() => { const sc = document.activeElement; const s = getComputedStyle(sc); return sc.matches(".lp-feat-scroller") && sc.matches(":focus-visible") && parseFloat(s.outlineWidth) >= 2 && s.outlineStyle !== "none"; });
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(700);
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(700);
      const two = await state(page);
      await page.keyboard.press("ArrowLeft");
      await page.waitForTimeout(700);
      const one = await state(page);
      check("390 px: focused (with a visible ring), Right Right moves the row two cards and Left one back; the dots follow", ring && Math.abs(two.at - 2) < 0.02 && two.current === 2 && Math.abs(one.at - 1) < 0.02 && one.current === 1, JSON.stringify({ ring, two: [two.at, two.current], one: [one.at, one.current] }));
      // Dots: tap the 7th, its card lands on the gutter; the last one reaches the end.
      await page.locator(".lp-feat-dot").nth(6).tap();
      await page.waitForTimeout(900);
      const seventh = await cardLeft(page, 6);
      const s7 = await state(page);
      await page.locator(".lp-feat-dot").nth(8).tap();
      await page.waitForTimeout(900);
      const s9 = await state(page);
      check("390 px: tapping dot 7 brings card 7 to the gutter (and makes it current); dot 9 reaches the last card", Math.abs(seventh - m.gutter) < 1 && s7.current === 6 && s9.current === 8, JSON.stringify({ seventh, gutter: m.gutter, s7: s7.current, s9: s9.current }));
    }
    await page.context().close();
  }

  // ---- Reduced motion: the dots jump, no smooth scrolling ----
  {
    const page = await open(browser, { width: 390, reduced: true });
    await page.locator(".lp-feat-dot").nth(4).tap();
    await page.waitForTimeout(60);
    const left = await cardLeft(page, 4);
    const m = await measure(page);
    check("390 px reduced motion: a dot jumps straight to its card (no smooth scroll)", Math.abs(left - m.gutter) < 1, left);
    await page.context().close();
  }

  // ---- A phone on its side: still a row, nothing sideways ----
  {
    const page = await open(browser, { width: 667, height: 375 });
    const m = await measure(page);
    check("landscape 667 x 375: the Features row, cards 340 px, no sideways page scroll", m.display === "flex" && Math.abs(m.cardW - 340) < 1 && m.pageOverflow <= 0 && m.dotsShown === CARDS, JSON.stringify({ display: m.display, cardW: m.cardW, overflow: m.pageOverflow }));
    await page.context().close();
  }

  // ---- A click on a feature block takes the visitor back up to "or browse materials without an account", which pops ----
  const nudge = async (page, nth, how = "click") => {
    await page.waitForFunction(() => window.__lpMotion === true, null, { timeout: 30000 });
    const card = page.locator("#features li[data-nudge-browse]").nth(nth);
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    const before = await page.evaluate(() => Math.round(scrollY));
    const t0 = Date.now();
    if (how === "tap") await card.tap();
    else await card.click();
    await page.waitForFunction(() => document.getElementById("hero-browse")?.hasAttribute("data-pop"), null, { timeout: 8000 });
    const ms = Date.now() - t0;
    const info = await page.evaluate(() => {
      const link = document.getElementById("hero-browse");
      const r = link.getBoundingClientRect();
      const cs = getComputedStyle(link);
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), headerBottom: Math.round(document.querySelector("header").getBoundingClientRect().bottom), vh: innerHeight, scrollY: Math.round(scrollY), animation: cs.animationName, running: link.getAnimations().some((a) => a.animationName === "lp-pop" && a.playState === "running"), bg: cs.backgroundColor };
    });
    return { before, ms, ...info };
  };
  const gone = (page) => page.waitForFunction(() => !document.getElementById("hero-browse").hasAttribute("data-pop"), null, { timeout: 5000 }).then(() => true, () => false);
  const onScreen = (n) => n.top >= n.headerBottom && n.bottom <= n.vh;
  {
    const page = await open(browser, { width: 1280 });
    const n = await nudge(page, 2);
    check("1280 px: a click on the Quiz block scrolls up so \"or browse materials without an account\" is fully on screen under the top bar, and it pops (the lp-pop animation runs)", n.scrollY < n.before && onScreen(n) && n.animation === "lp-pop" && n.running, JSON.stringify(n));
    const ended = await gone(page);
    const n2 = await nudge(page, 8);
    check("1280 px: the pop stops by itself, and the wide Public or private block does the same", ended && n2.scrollY < n2.before && onScreen(n2) && n2.running, JSON.stringify({ ended, n2 }));
    await page.context().close();
  }
  {
    const page = await open(browser, { width: 390 });
    const n = await nudge(page, 1, "tap");
    check("390 px: a tap on a block in the swipe row does the same: back up to the link, on screen, popping", n.scrollY < n.before && onScreen(n) && n.animation === "lp-pop" && n.running, JSON.stringify(n));
    await page.context().close();
  }
  {
    const page = await open(browser, { width: 1280, reduced: true });
    const n = await nudge(page, 2);
    check("1280 px reduced motion: the page jumps at once (no smooth scroll) and the link is highlighted without moving (no animation)", n.scrollY < n.before && onScreen(n) && n.ms < 2500 && n.animation === "none" && n.bg !== "rgba(0, 0, 0, 0)", JSON.stringify(n));
    await page.context().close();
  }

  check("no errors in the pages", pageErrors.length === 0, pageErrors[0]);
} catch (err) {
  error(err);
} finally {
  await browser.close();
  finish();
}
