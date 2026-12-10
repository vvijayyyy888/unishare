// The landing page (/) on phones (under 768 px), and the promise that desktop and tablet
// (768 px and wider) did not change. Phones: no sideways scroll, no text spilling out of its box,
// 44 px touch targets, text of at least 12 px, no layout shift, light and dark, reduced motion,
// the keyboard and landscape. Desktop and
// tablet: the sizes the phone changes replaced, pinned, so a phone rule that leaks past
// 767 px fails here. Needs only the running app (no account, no AI).
import { BASE_URL as BASE, reporter } from "../support/env.mjs";
import { launchBrowser, watchErrors } from "../support/browser.mjs";

const { check, error, finish } = reporter();
const pageErrors = [];

/** The page, scrolled through once (so every section is drawn and the lazy tour has loaded), back at the top. */
async function open(browser, { width, height = 900, scheme = "light", reduced = true, phone = width < 768 }) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, ...(reduced ? { reducedMotion: "reduce" } : {}), ...(phone ? { isMobile: true, hasTouch: true } : {}) });
  await context.addInitScript(() => {
    window.__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  const page = await context.newPage();
  watchErrors(page, `mobile ${width}`, pageErrors);
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  await page.waitForTimeout(600);
  await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let y = 0; y < document.documentElement.scrollHeight; y += 350) {
      scrollTo(0, y);
      await wait(110);
    }
    await wait(500);
    scrollTo(0, 0);
    await wait(300);
  });
  await page.waitForSelector("#tour .tour-sheet:not([inert]) [role=tab]", { timeout: 30000 });
  await page.waitForTimeout(500);
  return page;
}

/** Everything a phone check needs, measured in the page. */
const measure = (page) =>
  page.evaluate(() => {
    const visible = (el) => {
      const s = getComputedStyle(el);
      const b = el.getBoundingClientRect();
      return s.visibility !== "hidden" && s.display !== "none" && b.width > 0 && b.height > 0 && !el.closest(".sr-only,[hidden],[inert]");
    };
    const name = (el) => `${el.tagName.toLowerCase()}${typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : ""} "${(el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 24)}"`;
    // Touch targets. Links inside a sentence are exempt (WCAG), and so are the dots of the tour and of the
    // Features and How it works rows (a dot per card can't be 44 px wide on a phone), which have their own minimum below.
    const targets = [...document.querySelectorAll("a[href], button, summary, input, select, textarea, [role=tab]")].filter(visible);
    const inSentence = (el) => getComputedStyle(el).display === "inline" && !!el.parentElement && (el.parentElement.textContent ?? "").trim().length > (el.textContent ?? "").trim().length + 3;
    const small = targets.filter((el) => !el.matches(".tour-dot, .lp-feat-dot, .lp-how-dot") && !inSentence(el)).map((el) => ({ el: name(el), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) })).filter((t) => Math.min(t.w, t.h) < 44);
    const dots = [...document.querySelectorAll(".tour-dot, .lp-feat-dot, .lp-how-dot")].filter(visible).map((el) => el.getBoundingClientRect());
    // Text under 12 px (the decorative scenes are pictures: aria-hidden).
    const tiny = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent.trim() || seen.has(el) || el.closest("[aria-hidden=true],.sr-only,[hidden],script,style,noscript")) continue;
      seen.add(el);
      if (visible(el) && parseFloat(getComputedStyle(el).fontSize) < 12) tiny.push(`${getComputedStyle(el).fontSize} ${name(el)}`);
    }
    // Text spilling out of its box, and anything wider than the screen (the swipe rows of the tour and of Features scroll on purpose).
    const hasText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const spill = [...document.querySelectorAll("main *, header *, footer *")]
      .filter((el) => hasText(el) && !el.closest("[aria-hidden=true],.tour-tabs,.lp-feat-scroller,.lp-how-scroller,.sr-only,[hidden],[inert]") && getComputedStyle(el).overflowX === "visible" && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1)
      .map(name)
      .slice(0, 5);
    const wide = [...document.querySelectorAll("body *")]
      .filter((el) => visible(el) && !el.closest("[aria-hidden=true],.tour-tabs,.lp-feat-scroller,.lp-how-scroller") && (el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().left < -1))
      .map(name)
      .slice(0, 5);
    return { overflow: document.documentElement.scrollWidth - innerWidth, small, dots: { count: dots.length, minW: Math.min(...dots.map((d) => d.width)), minH: Math.min(...dots.map((d) => d.height)) }, tiny: [...new Set(tiny)].slice(0, 6), spill, wide, cls: window.__cls };
  });

/**
 * The lines joining the How it works steps that run over a step's title or text. Measured on layout
 * boxes inside the step (offset*), not on screen, so a line that has not been drawn in yet still counts.
 */
const linesOverText = (page) =>
  page.evaluate(() => {
    const crossing = [];
    for (const line of document.querySelectorAll(".lp-how-steps .lp-how-connector")) {
      if (line.offsetWidth === 0 || line.offsetHeight === 0) continue;
      const step = line.parentElement;
      const origin = step.getBoundingClientRect();
      for (const el of step.querySelectorAll("h3, p")) {
        const range = document.createRange();
        range.selectNodeContents(el);
        for (const r of range.getClientRects()) {
          const left = r.left - origin.left;
          const top = r.top - origin.top;
          if (line.offsetLeft < left + r.width && line.offsetLeft + line.offsetWidth > left && line.offsetTop < top + r.height && line.offsetTop + line.offsetHeight > top) {
            crossing.push(`${el.tagName.toLowerCase()} "${(el.textContent ?? "").slice(0, 24)}" at ${Math.round(left)}-${Math.round(left + r.width)}, line at ${line.offsetLeft}`);
            break;
          }
        }
      }
    }
    return crossing;
  });

const browser = await launchBrowser();
try {
  // ---- Phones: 360, 390, 430, in light and dark ----
  for (const [width, scheme] of [[360, "light"], [390, "dark"], [430, "light"], [767, "light"]]) {
    const page = await open(browser, { width, scheme });
    const m = await measure(page);
    check(`${width} px ${scheme}: no sideways scroll, no text spilling out, nothing wider than the screen`, m.overflow <= 0 && m.spill.length === 0 && m.wide.length === 0, JSON.stringify({ overflow: m.overflow, spill: m.spill, wide: m.wide }));
    check(`${width} px ${scheme}: every touch target is at least 44 px (the dots of the tour and of the Features and How it works rows: 44 px tall, 24 px or more wide)`, m.small.length === 0 && m.dots.count === 22 && m.dots.minH >= 44 && m.dots.minW >= 24, JSON.stringify({ small: m.small.slice(0, 4), dots: m.dots }));
    check(`${width} px ${scheme}: all text is at least 12 px (outside the decorative scenes)`, m.tiny.length === 0, m.tiny.join(" | "));
    const crossing = await linesOverText(page);
    check(`${width} px ${scheme}: How it works: no line is drawn across the text of a step`, crossing.length === 0, crossing.join(" | "));
    // The menu: a 44 px button, items of 44 px, opens with Enter and closes with Escape, focus ring visible.
    const menu = page.locator("header button[aria-controls]");
    await menu.focus();
    await page.keyboard.press("Enter");
    const open1 = await menu.getAttribute("aria-expanded");
    // Only the links a visitor sees: "Open app" sits hidden in the same place as Log in.
    const items = await page.evaluate(() => [...document.querySelectorAll("header .absolute a")].filter((a) => getComputedStyle(a).visibility !== "hidden").map((a) => Math.round(a.getBoundingClientRect().height)));
    const ring = await page.evaluate(() => parseFloat(getComputedStyle(document.activeElement).outlineWidth));
    const box = await menu.boundingBox();
    await page.keyboard.press("Escape");
    check(`${width} px ${scheme}: the menu is a 44 px button, its items are 44 px, it opens with Enter, closes with Escape and shows a focus ring`, open1 === "true" && (await menu.getAttribute("aria-expanded")) === "false" && box.width >= 44 && box.height >= 44 && items.length === 4 /* Features, How it works, FAQ, Log in */ && items.every((h) => h >= 44) && ring >= 2, JSON.stringify({ open1, box, items, ring }));
    await page.context().close();
  }

  // ---- How it works: on phones the three steps are one swipe row of cards; from 768 px the grid and its lines, centred ----
  for (const width of [360, 412]) {
    const page = await open(browser, { width });
    await page.waitForFunction(() => document.querySelector(".lp-how-scroller")?.getAttribute("role") === "region", null, { timeout: 30000 });
    const v = await page.evaluate(() => {
      const sc = document.querySelector(".lp-how-scroller");
      const row = sc.querySelector(".lp-how-steps");
      const cards = [...row.children];
      const rects = cards.map((c) => c.getBoundingClientRect());
      const dots = [...document.querySelectorAll(".lp-how-dot")];
      return {
        display: getComputedStyle(row).display,
        snap: getComputedStyle(sc).scrollSnapType,
        snapAlign: getComputedStyle(cards[0]).scrollSnapAlign,
        cards: cards.length,
        oneLine: new Set(rects.map((r) => Math.round(r.top))).size === 1,
        sameHeight: new Set(rects.map((r) => Math.round(r.height))).size === 1,
        width: Math.round(rects[0].width),
        left: Math.round(rects[0].left),
        peek: Math.round(innerWidth - rects[1].left),
        scrolls: sc.scrollWidth > sc.clientWidth + 100,
        pageOverflow: document.documentElement.scrollWidth - innerWidth,
        role: sc.getAttribute("role"),
        label: sc.getAttribute("aria-label"),
        tab: sc.tabIndex,
        numbers: cards.map((c) => c.querySelector("span.rounded-full")?.textContent.trim()).join(""),
        lines: [...row.querySelectorAll(".lp-how-connector")].filter((l) => getComputedStyle(l).display !== "none").length,
        dots: dots.map((d) => ({ name: d.getAttribute("aria-label"), box: [Math.round(d.getBoundingClientRect().width), Math.round(d.getBoundingClientRect().height)], current: d.hasAttribute("aria-current") })),
      };
    });
    const want = Math.round(Math.min(340, width * 0.8));
    check(`${width} px: How it works: the 3 steps are one scroll-snap row on one line, as tall as each other, cards ${want} px wide on the 16 px gutter with the next one peeking in; the row scrolls, the page doesn't`, v.display === "flex" && v.snap.startsWith("x mandatory") && v.snapAlign === "start" && v.cards === 3 && v.oneLine && v.sameHeight && Math.abs(v.width - want) <= 1 && v.left === 16 && v.peek > 20 && v.peek < 80 && v.scrolls && v.pageOverflow <= 0, JSON.stringify(v));
    check(`${width} px: How it works: a focusable region "Steps", the steps numbered 1 2 3 with no lines between them, 3 dots named "Go to step n of 3" (24 px or more wide, 44 px tall), the first one current`, v.role === "region" && v.label === "Steps" && v.tab === 0 && v.numbers === "123" && v.lines === 0 && v.dots.length === 3 && v.dots.every((d, i) => d.name === `Go to step ${i + 1} of 3` && d.box[0] >= 24 && d.box[1] >= 44 && d.current === (i === 0)), JSON.stringify({ role: v.role, label: v.label, tab: v.tab, numbers: v.numbers, lines: v.lines, dots: v.dots }));
    if (width === 412) {
      const where = () =>
        page.evaluate(() => {
          const sc = document.querySelector(".lp-how-scroller");
          const li = sc.querySelectorAll("li");
          const step = li[1].offsetLeft - li[0].offsetLeft;
          return { at: +(sc.scrollLeft / step).toFixed(2), current: [...document.querySelectorAll(".lp-how-dot")].findIndex((d) => d.hasAttribute("aria-current")), end: sc.scrollLeft >= sc.scrollWidth - sc.clientWidth - 2 };
        });
      await page.focus(".lp-how-scroller");
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(300);
      const one = await where();
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(300);
      const two = await where();
      await page.keyboard.press("ArrowLeft");
      await page.waitForTimeout(300);
      const back = await where();
      await page.locator(".lp-how-dot").nth(2).tap();
      await page.waitForTimeout(400);
      const last = await where();
      check(`${width} px: How it works: focused, Right moves the row to step 2 and Right again to step 3 (the end of the row), Left goes back to step 2, and tapping the third dot goes to step 3; the dots follow`, Math.abs(one.at - 1) < 0.02 && one.current === 1 && two.end && two.current === 2 && Math.abs(back.at - 1) < 0.02 && back.current === 1 && last.end && last.current === 2, JSON.stringify({ one, two, back, last }));
    }
    await page.context().close();
  }
  for (const width of [768, 1280]) {
    const page = await open(browser, { width });
    const v = await page.evaluate(() => {
      const sc = document.querySelector(".lp-how-scroller");
      const row = sc.querySelector(".lp-how-steps");
      const cs = getComputedStyle(row);
      return {
        display: cs.display,
        columns: cs.gridTemplateColumns.split(" ").length,
        overflow: sc.scrollWidth - sc.clientWidth,
        role: sc.getAttribute("role"),
        tab: sc.tabIndex,
        dots: getComputedStyle(document.querySelector(".lp-how-dots")).display,
        lines: [...row.querySelectorAll(".lp-how-connector")].filter((l) => getComputedStyle(l).display !== "none").length,
        frame: getComputedStyle(row.children[0]).borderTopWidth,
      };
    });
    // Centred: the row of numbers under the heading, each number in the middle of its column, each line
    // 14 px from the numbers it joins (measured on layout boxes, so a line not drawn in yet still counts).
    const c = await page.evaluate(() => {
      const sec = document.querySelector("#how-it-works");
      const mid = (r) => r.left + r.width / 2;
      const heading = sec.querySelector("h2").getBoundingClientRect();
      const steps = [...sec.querySelectorAll(".lp-how-steps > li")];
      const circles = steps.map((li) => li.querySelector(":scope > span:not(.lp-how-connector)").getBoundingClientRect());
      const lines = steps.flatMap((li) => {
        const l = li.querySelector(".lp-how-connector");
        const left = li.getBoundingClientRect().left + (l?.offsetLeft ?? 0);
        return l ? [{ left, right: left + l.offsetWidth }] : [];
      });
      return {
        numbers: steps.map((li, i) => +Math.abs(mid(circles[i]) - mid(li.getBoundingClientRect())).toFixed(1)),
        row: +Math.abs((mid(circles[0]) + mid(circles.at(-1))) / 2 - mid(heading)).toFixed(1),
        gaps: lines.flatMap((l, i) => [+(l.left - circles[i].right).toFixed(1), +(circles[i + 1].left - l.right).toFixed(1)]),
        align: [...new Set(steps.map((li) => getComputedStyle(li.querySelector("h3")).textAlign))],
      };
    });
    const centred = c.numbers.every((d) => d <= 1) && c.row <= 1 && c.gaps.length === 4 && c.gaps.every((g) => Math.abs(g - 14) <= 1) && c.align.join() === "center";
    check(`${width} px: How it works: centred under the heading, each number in the middle of its column, titles and text centred, each line 14 px from the numbers it joins`, centred, JSON.stringify(c));
    check(`${width} px: How it works: unchanged, 3 steps in 3 columns joined by their 2 lines, no scrolling, no region or extra tab stop, no dots, no card frames`, v.display === "grid" && v.columns === 3 && v.overflow <= 0 && v.role === null && v.tab === -1 && v.dots === "none" && v.lines === 2 && v.frame === "0px", JSON.stringify(v));
    await page.context().close();
  }

  // ---- Phones with motion on: no layout shift while reading down the page ----
  for (const width of [360, 390, 430]) {
    const page = await open(browser, { width, reduced: false });
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(1200);
    const m = await measure(page);
    check(`${width} px with motion: layout shift stays under 0.01 while scrolling the whole page`, m.cls < 0.01, m.cls.toFixed(4));
    // The dot grid behind the hero is drawn and swells in a slow wave on phones too, as on desktop: a canvas with
    // dots in it whose pixels change within a second and a half (the wrapper has no CSS animation any more).
    const wave = await page.evaluate(async () => {
      const el = document.querySelector(".lp-hero-dots");
      const alpha = () => {
        const d = el.getContext("2d").getImageData(0, 0, el.width, el.height).data;
        const a = new Uint8Array(d.length / 4);
        for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
        return a;
      };
      const before = alpha();
      await new Promise((r) => setTimeout(r, 1500));
      const after = alpha();
      let lit = 0;
      let changed = 0;
      for (let i = 0; i < before.length; i++) {
        if (before[i] > 8) lit++;
        if (Math.abs(before[i] - after[i]) > 3) changed++;
      }
      return { display: getComputedStyle(el).display, animation: getComputedStyle(el.parentElement).animationName, lit, changed };
    });
    check(`${width} px with motion: the dot grid behind the hero is shown and moves, as on desktop`, wave.display === "block" && wave.animation === "none" && wave.lit > 1000 && wave.changed > 100, JSON.stringify(wave));
    await page.context().close();
  }

  // ---- 640 to 767 px (large phones, small landscape phones): phone spacing and targets ----
  for (const width of [639, 640, 700, 767]) {
    const page = await open(browser, { width });
    const v = await page.evaluate(() => ({
      pad: getComputedStyle(document.querySelector("#features .lp-pad")).paddingTop,
      backdrop: getComputedStyle(document.querySelector(".lp-hero-backdrop")).display,
      backdropAnimation: getComputedStyle(document.querySelector(".lp-hero-backdrop")).animationName,
      h1: getComputedStyle(document.querySelector("#hero-title")).fontSize,
    }));
    // The dot grid is drawn on phones too; with reduced motion (this page) it stands still.
    check(`${width} px: sections 48 px apart, the dot grid is shown (still, with reduced motion), headline 64 px`, v.pad === "48px" && v.backdrop === "block" && v.backdropAnimation === "none" && v.h1 === "64px", JSON.stringify(v));
    const m = await measure(page);
    check(`${width} px: no sideways scroll, 44 px targets, 12 px text`, m.overflow <= 0 && m.small.length === 0 && m.tiny.length === 0 && m.spill.length === 0, JSON.stringify({ overflow: m.overflow, small: m.small.slice(0, 3), tiny: m.tiny, spill: m.spill }));
    await page.context().close();
  }

  // ---- Landscape: a phone on its side (667 x 375) gets the phone rules; a larger one (844 x 390) is 'tablet' and must be unchanged ----
  const side = await open(browser, { width: 667, height: 375 });
  const sideM = await measure(side);
  check("landscape 667 x 375: no sideways scroll, 44 px targets, 12 px text, the menu button is shown", sideM.overflow <= 0 && sideM.small.length === 0 && sideM.tiny.length === 0 && (await side.locator("header button[aria-controls]").isVisible()), JSON.stringify({ overflow: sideM.overflow, small: sideM.small.slice(0, 3), tiny: sideM.tiny }));
  await side.context().close();

  // ---- Desktop and tablet keep their own values: the ones the phone changes replaced (the hero: hero.e2e.mjs) ----
  const EXPECT = {
    768: { section: "112px", tour: "96px", cta: "80px", heroTop: "80px", heroBottom: "96px", h1: "64px" },
    1024: { section: "112px", tour: "96px", cta: "80px", heroTop: "80px", heroBottom: "96px", h1: "64px" },
    1440: { section: "112px", tour: "96px", cta: "80px", heroTop: "80px", heroBottom: "96px", h1: "64px" },
  };
  for (const width of [768, 1024, 1440]) {
    const page = await open(browser, { width, height: width === 768 ? 1024 : 900 });
    const v = await page.evaluate(() => {
      const css = (sel, prop) => getComputedStyle(document.querySelector(sel))[prop];
      const rect = (sel) => {
        const r = document.querySelector(sel).getBoundingClientRect();
        return `${Math.round(r.width)}x${Math.round(r.height)}`;
      };
      return {
        section: css("#features .lp-pad", "paddingTop"),
        tour: css("#tour .lp-pad", "paddingTop"),
        cta: css("#cta-title", "fontSize") && getComputedStyle(document.querySelector("#cta-title").closest("section").querySelector(".lp-pad")).paddingTop,
        heroTop: css(".lp-hero-inner", "paddingTop"),
        heroBottom: css(".lp-hero-inner", "paddingBottom"),
        h1: css("#hero-title", "fontSize"),
        backdrop: css(".lp-hero-backdrop", "display"),
        logo: rect("header a[aria-label='UniShare home']").split("x")[1],
        start: rect("header a[href='/signup']").split("x")[1],
        footerLink: css("footer nav a", "display"),
        footerLinkH: Math.round(document.querySelector("footer nav a").getBoundingClientRect().height),
        theme: rect("header [role=group] button"),
        chip: css("#showcase-title ~ * li span.rounded-full, section[aria-labelledby=showcase-title] li span.rounded-full", "fontSize"),
        menuHidden: css("header button[aria-controls]", "display") === "none" || document.querySelector("header button[aria-controls]").getBoundingClientRect().width === 0,
        connector: css(".lp-how-connector", "display"),
      };
    });
    const want = EXPECT[width];
    const same =
      v.section === want.section && v.tour === want.tour && v.cta === want.cta && v.heroTop === want.heroTop && v.heroBottom === want.heroBottom && v.h1 === want.h1 &&
      v.backdrop === "block" && v.logo === "28" && v.start === "40" && v.footerLink === "inline" && v.footerLinkH < 30 && v.theme === "32x32" && v.chip === "12px" /* the Shared library cards are 12 px at every width since the fan (showcase.e2e.mjs) */ && v.menuHidden && v.connector === "block";
    check(`${width} px: spacing, headline, header, footer, sample cards and the How it works lines have their desktop and tablet values (no phone rule leaks past 767 px)`, same, JSON.stringify(v));
    const crossing = await linesOverText(page);
    check(`${width} px: How it works: no line is drawn across the text of a step`, crossing.length === 0, crossing.join(" | "));
    await page.context().close();
  }

  // ---- The colour theme switch: in the top bar from 768 px, at the top of the menu on phones, and no longer in the footer ----
  for (const width of [360, 412]) {
    const page = await open(browser, { width });
    const before = await page.evaluate(() => ({
      shownBeforeOpen: [...document.querySelectorAll("header [role=group] button")].filter((b) => b.getBoundingClientRect().width > 0).length,
      footerSwitches: document.querySelectorAll("footer [role=group]").length,
    }));
    await page.locator("header button[aria-controls]").tap();
    const v = await page.evaluate(() => {
      const panel = document.querySelector("header .absolute");
      const row = panel.firstElementChild;
      const group = row.querySelector("[role=group]");
      const buttons = [...group.querySelectorAll("button")];
      return {
        isRow: row.classList.contains("lp-menu-theme"),
        topGap: Math.round(row.getBoundingClientRect().top - panel.getBoundingClientRect().top),
        word: row.querySelector("span")?.textContent,
        group: group.getAttribute("aria-label"),
        names: buttons.map((b) => b.getAttribute("aria-label")),
        boxes: buttons.map((b) => { const r = b.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; }),
        pressed: buttons.filter((b) => b.getAttribute("aria-pressed") === "true").length,
        pageOverflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    await page.locator("header .lp-menu-theme button[aria-label='Dark theme']").tap();
    const dark = await page.evaluate(() => ({ dark: document.documentElement.classList.contains("dark"), pressed: document.querySelector("header .lp-menu-theme button[aria-label='Dark theme']").getAttribute("aria-pressed"), menuOpen: document.querySelector("header button[aria-controls]").getAttribute("aria-expanded") }));
    await page.locator("header .lp-menu-theme button[aria-label='Light theme']").tap();
    const light = await page.evaluate(() => ({ dark: document.documentElement.classList.contains("dark"), pressed: document.querySelector("header .lp-menu-theme button[aria-label='Light theme']").getAttribute("aria-pressed") }));
    check(`${width} px: the theme switch is not in the top bar or the footer, and is the first thing in the open menu: "Theme" and three 44 px buttons (Light, Dark, System), one pressed`, before.shownBeforeOpen === 0 && before.footerSwitches === 0 && v.isRow && v.topGap <= 12 && v.word === "Theme" && v.group === "Colour theme" && JSON.stringify(v.names) === JSON.stringify(["Light theme", "Dark theme", "System theme"]) && v.boxes.every((b) => b === "44x44") && v.pressed === 1 && v.pageOverflow <= 0, JSON.stringify({ before, v }));
    check(`${width} px: in the menu, Dark turns the page dark and Light turns it back; the menu stays open and the chosen button is pressed`, dark.dark && dark.pressed === "true" && dark.menuOpen === "true" && !light.dark && light.pressed === "true", JSON.stringify({ dark, light }));
    await page.context().close();
  }
  for (const width of [768, 1280]) {
    const page = await open(browser, { width });
    const v = await page.evaluate(() => {
      const header = document.querySelector("header");
      const group = header.querySelector("[role=group]");
      const buttons = [...group.querySelectorAll("button")];
      const login = [...header.querySelectorAll("a")].find((a) => a.textContent.trim() === "Log in" && a.getBoundingClientRect().width > 0);
      const g = group.getBoundingClientRect();
      const l = login.getBoundingClientRect();
      const h = header.getBoundingClientRect();
      return {
        shown: g.width > 0,
        names: buttons.map((b) => b.getAttribute("aria-label")),
        boxes: buttons.map((b) => { const r = b.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; }),
        beforeLogin: g.right < l.left && l.left - g.right < 24,
        inBar: g.left >= 0 && g.right <= innerWidth && g.top >= h.top && g.bottom <= h.bottom,
        headerHeight: Math.round(h.height),
        navOneLine: header.querySelector("nav ul").getBoundingClientRect().height < 50,
        pageOverflow: document.documentElement.scrollWidth - innerWidth,
        footerSwitches: document.querySelectorAll("footer [role=group]").length,
      };
    });
    await page.locator("header [role=group] button[aria-label='Dark theme']:visible").click();
    const dark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
    await page.locator("header [role=group] button[aria-label='Light theme']:visible").click();
    const light = await page.evaluate(() => !document.documentElement.classList.contains("dark"));
    check(`${width} px: the theme switch is in the top bar just before Log in and Start free (three 32 px buttons), the bar stays 64 px high with its links on one line and nothing wider than the screen, and the footer has none`, v.shown && JSON.stringify(v.names) === JSON.stringify(["Light theme", "Dark theme", "System theme"]) && v.boxes.every((b) => b === "32x32") && v.beforeLogin && v.inBar && Math.abs(v.headerHeight - 64) <= 2 && v.navOneLine && v.pageOverflow <= 0 && v.footerSwitches === 0, JSON.stringify(v));
    check(`${width} px: the top bar's Dark button turns the page dark and Light turns it back`, dark && light, JSON.stringify({ dark, light }));
    await page.context().close();
  }
  {
    // The legal pages share the top bar and the footer: the same switch at the top, none at the bottom.
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    watchErrors(page, "mobile legal", pageErrors);
    await page.goto(`${BASE}/privacy`, { waitUntil: "load" });
    const v = await page.evaluate(() => ({ top: [...document.querySelectorAll("header [role=group] button")].filter((b) => b.getBoundingClientRect().width > 0).length, footer: document.querySelectorAll("footer [role=group]").length }));
    check("the legal pages share it: the theme switch is in their top bar (3 buttons) and not in their footer", v.top === 3 && v.footer === 0, JSON.stringify(v));
    await context.close();
  }

  // ---- The footer: Product, Legal and Support side by side in one row at every width (beside the brand from 1024 px) ----
  for (const width of [320, 360, 390, 412, 768, 1024, 1280]) {
    const page = await open(browser, { width });
    const v = await page.evaluate(() => {
      const footer = document.querySelector("footer.lp-footer");
      const navs = [...footer.querySelectorAll("nav[aria-label]")].filter((n) => n.querySelector("h2"));
      const rects = navs.map((n) => n.getBoundingClientRect());
      const brand = footer.querySelector(".lp-foot-logo").closest("div").getBoundingClientRect();
      return {
        titles: navs.map((n) => n.querySelector("h2").textContent.trim()),
        tops: rects.map((r) => Math.round(r.top)),
        lefts: rects.map((r) => Math.round(r.left)),
        rights: rects.map((r) => Math.round(r.right)),
        widths: rects.map((r) => Math.round(r.width)),
        brand: { top: Math.round(brand.top), bottom: Math.round(brand.bottom), right: Math.round(brand.right) },
        vw: innerWidth,
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    const oneRow = v.titles.length === 3 && new Set(v.tops).size === 1;
    const inOrder = v.lefts[0] < v.lefts[1] && v.lefts[1] < v.lefts[2] && v.rights[0] <= v.lefts[1] && v.rights[1] <= v.lefts[2] && v.rights[2] <= v.vw;
    const brandOk = width >= 1024 ? v.brand.right <= v.lefts[0] && Math.abs(v.brand.top - v.tops[0]) <= 2 : v.brand.bottom <= v.tops[0];
    check(`${width} px: the footer's ${v.titles.join(", ")} are in one row ${width >= 1024 ? "beside" : "under"} the brand, each at least 80 px wide, and nothing goes sideways`, oneRow && inOrder && brandOk && v.widths.every((w) => w >= 80) && v.overflow <= 0, JSON.stringify(v));
    await page.context().close();
  }

  check("no errors in the pages", pageErrors.length === 0, pageErrors[0]);
} catch (err) {
  error(err);
} finally {
  await browser.close();
  finish();
}
