// The landing page's hero (/): text only and centred. The headline, the one sentence and both buttons are
// on the first screen at 1440x800, 1280x720 and 390x844; the headline and the section headings are larger
// than they were (fluid) and centred; "Start free" (-> /signup) is the big button (56 to 64 px, 18 to 20 px
// type, a glow, clear hover, pressed and focus states) and "See how it works" a smaller, quieter one; side
// by side on wide screens, stacked on phones; contrast, reduced motion, keyboard order, heading levels, no
// sideways scroll at seven widths and no layout shift. Needs only the running app (no account, no AI).
import { BASE_URL as BASE, reporter } from "../support/env.mjs";
import { launchBrowser, watchErrors } from "../support/browser.mjs";

const { check, error, finish } = reporter();
const pageErrors = [];

// How big things were before the hero became text only (px): the headline at 1024 px and wider and on phones,
// the sentence, and the section headings (Tailwind text-5xl from 640 px, text-3xl below), plus the old buttons.
const OLD = { h1: { wide: 52, phone: 46.4 }, sub: { wide: 18, phone: 16 }, h2: { wide: 48, phone: 30 }, buttonHeight: 44, buttonFont: 14 };

async function open(browser, { width, height, scheme = "light", reduced = false, js = true }) {
  const phone = width < 768;
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, ...(reduced ? { reducedMotion: "reduce" } : {}), javaScriptEnabled: js, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
  await context.addInitScript(() => {
    window.__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  const page = await context.newPage();
  watchErrors(page, `hero ${width}`, pageErrors);
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  await page.waitForTimeout(2600); // the headline's entrance (about 1.5 s) is over
  return page;
}

/** Everything about the hero that the checks need, measured in the page. */
const measure = (page) =>
  page.evaluate(() => {
    const rect = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, w: b.width, h: b.height };
    };
    const num = (v) => parseFloat(v);
    const rgb = (value) => {
      const n = (value.match(/-?[\d.]+/g) ?? []).map(Number);
      return value.startsWith("color(") ? n.slice(0, 3).map((x) => x * 255) : n.slice(0, 3);
    };
    const lum = ([r, g, b]) => {
      const f = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const contrast = (fg, bg) => {
      const a = lum(rgb(fg)), b = lum(rgb(bg));
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    };
    /** The text of each line: its words grouped by their top edge. */
    const lines = (el) => {
      const words = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        let off = 0;
        for (const part of n.textContent.split(/(\s+)/)) {
          if (part.trim()) {
            const r = document.createRange();
            r.setStart(n, off);
            r.setEnd(n, off + part.length);
            const b = r.getBoundingClientRect();
            words.push([Math.round(b.top), part, b.left]);
          }
          off += part.length;
        }
      }
      const rows = [];
      for (const [top, word, left] of words) {
        let row = rows.find((q) => Math.abs(q.top - top) < 8);
        if (!row) rows.push((row = { top, words: [] }));
        row.words.push([left, word]);
      }
      return rows.sort((a, b) => a.top - b.top).map((q) => q.words.sort((a, b) => a[0] - b[0]).map((w) => w[1]).join(" "));
    };
    const section = document.querySelector("#hero-title").closest("section");
    const h1 = document.querySelector("#hero-title");
    const sub = h1.nextElementSibling;
    const buttons = [...section.querySelectorAll("a")];
    const primary = buttons.find((a) => a.textContent.trim() === "Start free");
    const secondary = buttons.find((a) => a.textContent.trim() === "See how it works");
    const browse = buttons.find((a) => /browse materials/i.test(a.textContent));
    const style = (el) => {
      const cs = getComputedStyle(el);
      return { font: num(cs.fontSize), weight: cs.fontWeight, padL: num(cs.paddingLeft), padR: num(cs.paddingRight), radius: num(cs.borderTopLeftRadius), shadow: cs.boxShadow, color: cs.color, bg: cs.backgroundColor, transition: cs.transitionDuration, props: cs.transitionProperty };
    };
    const headings = [...document.querySelectorAll("h1, h2, h3")].map((h) => Number(h.tagName[1]));
    return {
      vw: innerWidth,
      vh: innerHeight,
      overflow: document.documentElement.scrollWidth - innerWidth,
      sectionHeight: section.getBoundingClientRect().height,
      stage: !!document.querySelector("[data-hero-stage], .hs-box, .hs-canvas"),
      pictures: [...section.querySelectorAll("img, svg, canvas, video, iframe")].filter((el) => !el.closest(".us-logo")).length,
      h1: { ...rect(h1), ...style(h1), align: getComputedStyle(h1).textAlign, wrap: getComputedStyle(h1).textWrap, rows: lines(h1), over: h1.scrollWidth - h1.clientWidth, color: getComputedStyle(h1).color },
      sub: { ...rect(sub), font: num(getComputedStyle(sub).fontSize), align: getComputedStyle(sub).textAlign, rows: lines(sub), color: getComputedStyle(sub).color },
      pageBg: getComputedStyle(document.body).backgroundColor,
      primary: { ...rect(primary), ...style(primary), href: primary.getAttribute("href"), index: buttons.indexOf(primary) },
      secondary: { ...rect(secondary), ...style(secondary), href: secondary.getAttribute("href"), index: buttons.indexOf(secondary) },
      browse: { ...rect(browse), href: browse.getAttribute("href"), index: buttons.indexOf(browse), font: num(getComputedStyle(browse).fontSize), italic: getComputedStyle(browse).fontStyle, id: browse.id },
      topBar: (() => { const a = document.querySelector("header a[href='/signup']"); return { ...rect(a), font: num(getComputedStyle(a).fontSize) }; })(),
      contrastPrimary: contrast(getComputedStyle(primary).color, getComputedStyle(primary).backgroundColor),
      contrastSecondary: contrast(getComputedStyle(secondary).color, getComputedStyle(secondary).backgroundColor),
      contrastH1: contrast(getComputedStyle(h1).color, getComputedStyle(document.body).backgroundColor),
      contrastSub: contrast(getComputedStyle(sub).color, getComputedStyle(document.body).backgroundColor),
      headings,
      runningAnimations: section.getAnimations({ subtree: true }).filter((a) => a.playState === "running" && a.effect.getTiming().iterations !== Infinity).length,
    };
  });

const within = (b, vh) => b.top >= 0 && b.bottom <= vh;
const centred = (b, vw, tol = 1.5) => Math.abs((b.left + b.right) / 2 - vw / 2) <= tol;

const browser = await launchBrowser();
try {
  // ---- The first screen at 1440x800, 1280x720 and 390x844 ----
  for (const [width, height, phone] of [[1440, 800, false], [1280, 720, false], [390, 844, true]]) {
    const page = await open(browser, { width, height });
    const m = await measure(page);
    const rows = m.h1.rows;
    const widest = Math.max(...m.sub.rows.map((r) => r.length));
    check(`${width}x${height}: the hero is text only: no animated story, stage or picture in it`, !m.stage && m.pictures === 0, JSON.stringify({ stage: m.stage, pictures: m.pictures }));
    check(`${width}x${height}: the headline, the sentence, both buttons and the browse link are all visible without scrolling`, within(m.h1, m.vh) && within(m.sub, m.vh) && within(m.primary, m.vh) && within(m.secondary, m.vh) && within(m.browse, m.vh), JSON.stringify({ h1: [m.h1.top, m.h1.bottom], sub: [m.sub.top, m.sub.bottom], primary: [m.primary.top, m.primary.bottom], secondary: [m.secondary.top, m.secondary.bottom], browse: [m.browse.top, m.browse.bottom], vh: m.vh }));
    check(`${width}x${height}: the headline and the sentence are centred (text and box)`, m.h1.align === "center" && m.sub.align === "center" && centred(m.h1, m.vw) && centred(m.sub, m.vw), JSON.stringify({ align: [m.h1.align, m.sub.align], h1: (m.h1.left + m.h1.right) / 2, vw: m.vw }));
    const old = phone ? OLD.h1.phone : OLD.h1.wide;
    const ratio = m.h1.font / old;
    check(`${width}x${height}: the headline is ${m.h1.font.toFixed(1)} px, 15 to 25 percent larger than the ${old} px it was, wrapped with text-wrap: balance`, ratio >= 1.15 && ratio <= 1.25 && /balance/.test(m.h1.wrap), JSON.stringify({ font: m.h1.font, ratio: +ratio.toFixed(3), wrap: m.h1.wrap }));
    check(`${width}x${height}: the headline breaks into balanced lines: ${JSON.stringify(rows)}`, phone ? rows.length >= 3 && rows.length <= 5 && Math.min(...rows.map((r) => r.length)) >= 8 : rows.length === 2 && rows.every((r) => r.length >= 16 && r.length <= 24), JSON.stringify(rows));
    const oldSub = phone ? OLD.sub.phone : OLD.sub.wide;
    check(`${width}x${height}: the sentence is ${m.sub.font.toFixed(1)} px (a little larger than the ${oldSub} px it was) with at most 60 characters a line`, m.sub.font / oldSub >= 1.05 && m.sub.font / oldSub <= 1.3 && widest <= 60, JSON.stringify({ font: m.sub.font, lines: m.sub.rows.map((r) => r.length) }));
    check(`${width}x${height}: the main button is "Start free" to /signup, ${m.primary.h.toFixed(0)} px tall, ${m.primary.font.toFixed(0)} px type, at least 32 px side padding, a pill with a glow`, m.primary.href === "/signup" && m.primary.h >= 56 && m.primary.h <= 64 && m.primary.font >= 18 && m.primary.font <= 20 && Math.min(m.primary.padL, m.primary.padR) >= 32 && m.primary.radius >= m.primary.h / 2 && m.primary.shadow !== "none", JSON.stringify({ h: m.primary.h, font: m.primary.font, pad: [m.primary.padL, m.primary.padR], radius: m.primary.radius, shadow: m.primary.shadow.slice(0, 60) }));
    check(`${width}x${height}: the second button, "See how it works" (#how-it-works), is larger than before (${m.secondary.h.toFixed(0)} px) but smaller, lighter and without a glow beside the main one`, m.secondary.href === "#how-it-works" && m.secondary.h > OLD.buttonHeight && m.secondary.h >= 48 && m.secondary.h < m.primary.h && m.secondary.font > OLD.buttonFont && m.secondary.font < m.primary.font && m.secondary.shadow === "none" && m.secondary.w < m.primary.w + 40, JSON.stringify({ h: [m.secondary.h, m.primary.h], font: [m.secondary.font, m.primary.font], shadow: m.secondary.shadow }));
    check(`${width}x${height}: "or browse materials without an account" is italic and ${m.browse.font.toFixed(0)} px (${width < 768 ? "small but easy to see on a phone, 15 to 17 px" : "18 to 22 px on a desktop"}; it was 14 px small print), with the id the feature blocks scroll to`, m.browse.italic === "italic" && (width < 768 ? m.browse.font >= 15 && m.browse.font <= 17 : m.browse.font >= 18 && m.browse.font <= 22) && m.browse.id === "hero-browse" && m.browse.href === "/browse", JSON.stringify({ font: m.browse.font, italic: m.browse.italic, id: m.browse.id }));
    check(`${width}x${height}: every target in the hero is at least 48 px tall, and the top bar's "Start free" is the plain button it was`, [m.primary, m.secondary, m.browse].every((b) => b.h >= 48) && m.topBar.font === 14 && m.topBar.h <= 44, JSON.stringify({ primary: m.primary.h, secondary: m.secondary.h, browse: m.browse.h, topBar: [m.topBar.h, m.topBar.font] }));
    if (phone) {
      const stacked = m.secondary.top >= m.primary.bottom + 8 && Math.abs(m.primary.left - m.secondary.left) < 1 && Math.abs(m.primary.w - m.secondary.w) < 1 && m.primary.w <= 360.5 && m.primary.w >= 340 && m.primary.index < m.secondary.index;
      check(`${width}x${height}: on a phone the buttons stack, full width up to 360 px, the main one first (${m.primary.h.toFixed(0)} and ${m.secondary.h.toFixed(0)} px tall)`, stacked && m.secondary.h >= 52 && m.primary.h >= 52, JSON.stringify({ primary: [m.primary.left, m.primary.top, m.primary.w], secondary: [m.secondary.left, m.secondary.top, m.secondary.w] }));
    } else {
      const gap = m.secondary.left - m.primary.right;
      const group = { left: m.primary.left, right: m.secondary.right };
      check(`${width}x${height}: the buttons sit side by side, centred, ${gap.toFixed(0)} px apart, the main one first`, Math.abs((m.primary.top + m.primary.bottom) / 2 - (m.secondary.top + m.secondary.bottom) / 2) <= 3 && gap >= 12 && gap <= 24 && centred(group, m.vw, 2) && m.primary.index < m.secondary.index, JSON.stringify({ gap, group, centre: (group.left + group.right) / 2, vw: m.vw }));
    }
    check(`${width}x${height}: contrast is at least 4.5:1: main button ${m.contrastPrimary.toFixed(1)}, second button ${m.contrastSecondary.toFixed(1)}, headline ${m.contrastH1.toFixed(1)}, sentence ${m.contrastSub.toFixed(1)}`, m.contrastPrimary >= 4.5 && m.contrastSecondary >= 4.5 && m.contrastH1 >= 4.5 && m.contrastSub >= 4.5, "");
    await page.context().close();
  }

  // ---- Dark mode: the same buttons and text keep their contrast ----
  for (const [width, height] of [[1440, 800], [390, 844]]) {
    const page = await open(browser, { width, height, scheme: "dark" });
    const m = await measure(page);
    check(`${width}x${height} dark: contrast is at least 4.5:1 (main button ${m.contrastPrimary.toFixed(1)}, second ${m.contrastSecondary.toFixed(1)}, headline ${m.contrastH1.toFixed(1)}, sentence ${m.contrastSub.toFixed(1)}) and the glow is there`, m.contrastPrimary >= 4.5 && m.contrastSecondary >= 4.5 && m.contrastH1 >= 4.5 && m.contrastSub >= 4.5 && m.primary.shadow !== "none", "");
    await page.context().close();
  }

  // ---- Every width: no sideways scroll, nothing wider than its box, no layout shift ----
  for (const width of [320, 360, 390, 430, 768, 1024, 1440]) {
    const page = await open(browser, { width, height: width >= 1024 ? 800 : width >= 768 ? 1024 : 844 });
    const m = await measure(page);
    const wide = await page.evaluate(() => [...document.querySelectorAll("main h1, main h2, main p")].filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === "visible" && !el.closest(".lp-fan, .lp-feat-scroller, .tour-tabs, [aria-hidden=true]")).map((el) => el.id || el.tagName).slice(0, 4));
    const cls = await page.evaluate(() => window.__cls);
    check(`${width} px: no sideways page scroll, no heading or text wider than its box, no layout shift while the page loads (CLS ${cls.toFixed(4)})`, m.overflow <= 0 && m.h1.over <= 1 && wide.length === 0 && cls < 0.01, JSON.stringify({ overflow: m.overflow, h1Over: m.h1.over, wide, cls }));
    check(`${width} px: the hero fits above the fold of its window and the main button is ${m.primary.h.toFixed(0)} px tall`, m.primary.h >= 56 && m.h1.rows.length >= 2 && (width >= 390 ? within(m.browse, m.vh) : m.browse.bottom > 0), JSON.stringify({ vh: m.vh, browseBottom: m.browse.bottom }));
    await page.context().close();
  }

  // ---- The section headings: larger, fluid, centred, in order ----
  for (const [width, height, phone] of [[1440, 900, false], [390, 844, true], [320, 640, true]]) {
    const page = await open(browser, { width, height, reduced: true });
    const h = await page.evaluate(() => {
      const mapped = [...document.querySelectorAll("main > section")].filter((s) => s.querySelector("h2")).map((s) => {
        const h2 = s.querySelector("h2");
        const wrap = h2.parentElement;
        const eyebrow = h2.previousElementSibling && h2.previousElementSibling.tagName === "P" ? h2.previousElementSibling : null;
        const intro = h2.nextElementSibling && h2.nextElementSibling.tagName === "P" ? h2.nextElementSibling : null;
        const b = h2.getBoundingClientRect();
        return { id: h2.id.replace("-title", ""), font: parseFloat(getComputedStyle(h2).fontSize), align: getComputedStyle(h2).textAlign, wrap: getComputedStyle(h2).textWrap, eyebrow: eyebrow ? getComputedStyle(eyebrow).textAlign : "-", intro: intro ? getComputedStyle(intro).textAlign : "-", over: h2.scrollWidth - h2.clientWidth, right: b.right, left: b.left, tag: wrap.tagName };
      });
      return { sections: mapped.filter((x) => x.id !== "hero-title" && x.id), h1s: document.querySelectorAll("main h1").length, levels: [...document.querySelectorAll("main h1, main h2, main h3")].map((x) => Number(x.tagName[1])), vw: innerWidth };
    });
    const old = phone ? OLD.h2.phone : OLD.h2.wide;
    const sizes = h.sections.map((x) => x.font);
    const skipped = h.levels.some((level, i) => i > 0 && level - h.levels[i - 1] > 1) || h.levels[0] !== 1;
    check(`${width} px: the ${h.sections.length} section headings are ${sizes[0].toFixed(1)} px (about 10 to 20 percent larger than the ${old} px they were), fluid, balanced`, h.sections.length === 6 && sizes.every((f) => f / old >= (width === 320 ? 1.08 : 1.1) && f / old <= 1.2) && h.sections.every((x) => /balance/.test(x.wrap)), JSON.stringify({ sizes, old }));
    check(`${width} px: every section's eyebrow, heading and intro are centred`, h.sections.every((x) => x.align === "center" && ["center", "-"].includes(x.eyebrow) && ["center", "-"].includes(x.intro)) && h.sections.every((x) => x.over <= 1 && x.left >= 0 && x.right <= h.vw), JSON.stringify(h.sections.map((x) => [x.id, x.align, x.eyebrow, x.intro])));
    check(`${width} px: one h1, then h2 for each section (levels in order: ${h.levels.join("")})`, h.h1s === 1 && !skipped && h.levels.filter((l) => l === 2).length === 6, JSON.stringify(h.levels));
    await page.context().close();
  }

  // ---- States: hover, pressed, keyboard focus and order, and reduced motion ----
  {
    const page = await open(browser, { width: 1280, height: 720 });
    const main = page.locator("#hero-title ~ div a", { hasText: "Start free" });
    const rest = await main.evaluate((a) => ({ bg: getComputedStyle(a).backgroundColor, shadow: getComputedStyle(a).boxShadow, duration: getComputedStyle(a).transitionDuration, props: getComputedStyle(a).transitionProperty }));
    await main.hover();
    await page.waitForTimeout(500);
    const hover = await main.evaluate((a) => ({ bg: getComputedStyle(a).backgroundColor, shadow: getComputedStyle(a).boxShadow }));
    await page.mouse.down();
    await page.waitForTimeout(450);
    const pressed = await main.evaluate((a) => ({ bg: getComputedStyle(a).backgroundColor, shadow: getComputedStyle(a).boxShadow, transform: getComputedStyle(a).transform }));
    // Let go away from the button: letting go on it would click the link and leave the page.
    await page.mouse.move(5, 5);
    await page.mouse.up();
    check("hover: the main button changes colour and the glow grows; it fades (a transition) when motion is allowed", hover.bg !== rest.bg && hover.shadow !== rest.shadow && parseFloat(rest.duration) > 0 && /box-shadow/.test(rest.props), JSON.stringify({ rest, hover }));
    check("pressed: the main button goes darker, its glow tightens and it is pressed in (scale)", pressed.bg !== hover.bg && pressed.shadow !== hover.shadow && pressed.transform !== "none", JSON.stringify({ hover: hover.bg, pressed: pressed.bg, transform: pressed.transform }));
    await page.context().close();
  }
  {
    // Keyboard, on a fresh page (Tab carries on from where the mouse last pressed): from the top, on to the main
    // button, the second button and the browse link.
    const page = await open(browser, { width: 1280, height: 720 });
    const events = [];
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press("Tab");
      const now = await page.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return { text: (a.textContent ?? "").trim().slice(0, 28), outline: parseFloat(cs.outlineWidth), style: cs.outlineStyle, offset: parseFloat(cs.outlineOffset), visible: a.matches(":focus-visible"), inHero: !!a.closest("section")?.querySelector("#hero-title") }; });
      events.push(now);
      if (now.text.startsWith("or browse")) break;
    }
    const order = events.map((e) => e.text);
    // The top bar has a "Start free" too (first in Tab order); the hero's is the one inside the hero.
    const at = events.findIndex((e) => e.inHero && e.text === "Start free");
    const ring = at >= 0 ? events[at] : null;
    check(`keyboard: after the top bar, Tab goes to the hero's Start free, then See how it works, then or browse materials (${order.slice(-4).join(" > ")})`, at > 0 && order[at + 1] === "See how it works" && order[at + 2]?.startsWith("or browse") && events[at - 1].text === "Start free" && !events[at - 1].inHero, order.join(" > "));
    check("keyboard: the focused main button has a clear ring (at least 3 px, spaced off the button)", !!ring && ring.style !== "none" && ring.outline >= 3 && ring.offset >= 3 && ring.visible, JSON.stringify(ring));
    await page.context().close();
  }
  {
    const page = await open(browser, { width: 1280, height: 720, reduced: true });
    const m = await measure(page);
    check("reduced motion: nothing in the hero is moving, and the buttons change glow and colour at once (no transition)", m.runningAnimations === 0 && parseFloat(m.primary.transition) === 0 && parseFloat(m.secondary.transition) === 0, JSON.stringify({ running: m.runningAnimations, primary: m.primary.transition, secondary: m.secondary.transition }));
    await page.context().close();
  }

  // ---- Without JavaScript the hero is all there ----
  {
    const page = await open(browser, { width: 1440, height: 800, js: false });
    const m = await measure(page);
    check("no JavaScript: the headline, the sentence and both buttons are drawn and on the first screen", within(m.h1, m.vh) && within(m.sub, m.vh) && within(m.primary, m.vh) && within(m.secondary, m.vh) && m.primary.href === "/signup", JSON.stringify({ h1: m.h1.bottom, primary: m.primary.bottom }));
    // The rule that holds the hero back until it has all arrived is plain CSS: without script nothing may stay hidden.
    const seen = await page.evaluate(() => [...document.querySelectorAll("#hero-title, #hero-title ~ *")].map((el) => getComputedStyle(el).visibility));
    check("no JavaScript: nothing in the hero is hidden (the rule that waits for the whole hero needs no script)", seen.length >= 4 && seen.every((v) => v === "visible"), JSON.stringify(seen));
    await page.context().close();
  }

  // ---- A hero that has only half arrived is never drawn ----
  // Centred text re-centres itself as more of it streams in, so on a slow connection a lone first word used to be
  // drawn in the middle and then jump. The hero stays hidden until its last element (.lp-hero-end) has been read.
  {
    const page = await open(browser, { width: 390, height: 844 });
    const done = await page.evaluate(() => {
      const inner = document.querySelector(".lp-hero-inner");
      const end = inner.lastElementChild;
      return {
        last: end.className,
        display: getComputedStyle(end).display,
        height: end.getBoundingClientRect().height,
        shown: [...inner.children].filter((c) => c !== end).every((c) => getComputedStyle(c).visibility === "visible"),
      };
    });
    check("once the hero has all arrived it is all drawn: the end marker is its last element and takes no room", done.last === "lp-hero-end" && done.display === "none" && done.height === 0 && done.shown, JSON.stringify(done));
    await page.context().close();

    // The page's HTML cut just after the headline's first word: what a slow connection has delivered at that moment.
    const html = await (await fetch(`${BASE}/`)).text();
    const cut = html.indexOf("</span>", html.indexOf('class="lp-hero-word"')) + "</span>".length;
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
    const half = await context.newPage();
    await half.route(`${BASE}/`, (route) => route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: html.slice(0, cut) }));
    await half.goto(`${BASE}/`, { waitUntil: "load" });
    const state = await half.evaluate(() => {
      const h1 = document.querySelector("#hero-title");
      return { words: h1.querySelectorAll(".lp-hero-word").length, visibility: getComputedStyle(h1).visibility, marker: !!document.querySelector(".lp-hero-end") };
    });
    check("a hero that has only half arrived (the page cut after the first headline word) stays hidden, so it can't jump when the rest comes", state.words === 1 && !state.marker && state.visibility === "hidden", JSON.stringify(state));
    await context.close();
  }

  check("no errors in the pages", pageErrors.length === 0, pageErrors[0]);
} catch (err) {
  error(err);
} finally {
  await browser.close();
  finish();
}
