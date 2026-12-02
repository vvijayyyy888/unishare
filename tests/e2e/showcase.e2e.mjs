// The Shared library section of the landing page (/): five sample cards in one fan at every
// width. The fan fits its box at every width (the overlap grows as the box shrinks, no
// breakpoints), the centre card is on top and readable, the cards behind show their edges,
// the float only adds to the fan, pauses off-screen and is gone with reduced motion, the
// list is labelled for screen readers and nothing in it can be focused, the text passes
// WCAG AA in both themes, and on phones nothing in the section is wider than the screen.
// Needs only the running app (no account, no AI).
import { BASE_URL as BASE, reporter } from "../support/env.mjs";
import { launchBrowser, watchErrors } from "../support/browser.mjs";

const { check, error, finish } = reporter();
const pageErrors = [];

async function open(browser, { width, height = 900, scheme = "light", reduced = true }) {
  const phone = width < 768;
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, ...(reduced ? { reducedMotion: "reduce" } : {}), ...(phone ? { isMobile: true, hasTouch: true } : {}) });
  await context.addInitScript(() => {
    window.__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  const page = await context.newPage();
  watchErrors(page, `showcase ${width}`, pageErrors);
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  // Smooth scrolling is on: wait until the fan has arrived and stays put.
  await page.evaluate(async () => {
    document.querySelector(".lp-fan").scrollIntoView({ block: "center", behavior: "instant" });
    await new Promise((r) => setTimeout(r, 900));
  });
  return page;
}

/** The fan at rest, measured in the page. */
const measure = (page) =>
  page.evaluate(() => {
    const fan = document.querySelector(".lp-fan");
    const box = document.querySelector(".lp-fan-box");
    const bb = box.getBoundingClientRect();
    const fb = fan.getBoundingClientRect();
    const cards = [...fan.querySelectorAll(".lp-fan-card")];
    const rects = cards.map((c) => c.getBoundingClientRect());
    const px = (el, p) => parseFloat(getComputedStyle(el)[p]);
    const z = cards.map((c) => +getComputedStyle(c).zIndex);
    const top = cards[z.indexOf(Math.max(...z))];
    const hitBy = (x, y, el) => el.contains(document.elementFromPoint(x, y));
    // Pixels of each card that show, along its middle line.
    const shows = cards.map((c, i) => {
      const b = rects[i];
      let n = 0;
      for (let x = Math.ceil(b.left) + 1; x < b.right - 1; x++) if (hitBy(x, b.top + b.height / 2, c)) n++;
      return n;
    });
    const badge = cards.map((c) => {
      const b = c.querySelector(".lp-fan-inner > div > span").getBoundingClientRect();
      return [b.left + 2, b.right - 2, b.left + b.width / 2].every((x) => hitBy(x, b.top + b.height / 2, c.querySelector(".lp-fan-inner > div > span")));
    });
    const topClear = [...top.querySelectorAll("span, p")].every((el) => {
      const b = el.getBoundingClientRect();
      return [[b.left + 1, b.top + 1], [b.right - 1, b.top + 1], [b.left + 1, b.bottom - 1], [b.right - 1, b.bottom - 1]].every(([x, y]) => hitBy(x, y, top));
    });
    const section = fan.closest("section");
    const intro = section.querySelector("h2 + p");
    const range = document.createRange();
    range.selectNodeContents(intro);
    return {
      boxW: bb.width,
      container: getComputedStyle(box).containerType,
      cardW: px(cards[0], "width"),
      step: px(cards[1], "left") - px(cards[0], "left"),
      turns: cards.map((c) => parseFloat(getComputedStyle(c).rotate) || 0),
      fanH: fb.height,
      insideBox: rects.every((b) => b.left >= bb.left - 0.5 && b.right <= bb.right + 0.5 && b.top >= fb.top - 0.5 && b.bottom <= fb.bottom + 0.5),
      centreOnTop: top === cards[Math.floor(cards.length / 2)],
      shows,
      badge,
      topClear,
      textFits: cards.every((c) => { const inner = c.querySelector(".lp-fan-inner"); return inner.scrollHeight <= inner.clientHeight + 0.5; }),
      // Phones: nothing in the section wider than the screen, every line of the intro starts and ends on it.
      wide: [...section.querySelectorAll("*")].filter((el) => { const b = el.getBoundingClientRect(); return b.width > 0 && (b.left < -0.5 || b.right > innerWidth + 0.5); }).length,
      introLines: [...range.getClientRects()].every((r) => r.left >= 0 && r.right <= innerWidth),
      pageOverflow: document.documentElement.scrollWidth - innerWidth,
    };
  });

const browser = await launchBrowser();
try {
  // ---- The fan at every width: one formula, no breakpoints ----
  const steps = [];
  for (const width of [1440, 1024, 768, 600, 430, 390, 360, 320]) {
    const page = await open(browser, { width });
    const m = await measure(page);
    steps.push([width, m.step]);
    const wantW = Math.min(300, 0.64 * m.boxW, m.boxW - 24 - 4 * 16);
    const wantStep = Math.min(0.45 * wantW, (m.boxW - wantW - 24) / 4);
    check(`${width} px: the fan sits in a size container, cards are min(300px, 64% of it) wide and step min(45% of a card, what fits), never under 16 px`, m.container === "inline-size" && Math.abs(m.cardW - wantW) < 0.6 && Math.abs(m.step - wantStep) < 0.6 && m.step >= 16, JSON.stringify({ box: m.boxW, cardW: m.cardW, step: m.step, wantW, wantStep }));
    check(`${width} px: every card stays inside the fan's box, nothing in the section is wider than the screen, no sideways scroll`, m.insideBox && m.wide === 0 && m.pageOverflow <= 0, JSON.stringify({ insideBox: m.insideBox, wide: m.wide, pageOverflow: m.pageOverflow }));
    check(`${width} px: the centre card is on top, all its text is clear and fits the card; every card behind shows at least the step`, m.centreOnTop && m.topClear && m.textFits && m.shows.every((s, i) => i === 2 || s >= Math.floor(m.step) - 2), JSON.stringify({ shows: m.shows, topClear: m.topClear, textFits: m.textFits }));
    const turnScale = m.turns[4] / 6;
    check(`${width} px: the turns are symmetric and follow the overlap (about -6, -3, 0, 3, 6 deg at the full 135 px step, flatter when tighter)`, Math.abs(m.turns[0] + m.turns[4]) < 0.01 && Math.abs(m.turns[1] * 2 - m.turns[0]) < 0.01 && m.turns[2] === 0 && Math.abs(turnScale - m.step / 135) < 0.03, m.turns.map((t) => t.toFixed(2)).join(" "));
    if (width <= 430) check(`${width} px: the intro under the heading is on screen, line by line`, m.introLines, "");
    if (width >= 1024) check(`${width} px: wide layout: 300 px cards, 45% step (135 px), every card's type badge shows`, Math.abs(m.cardW - 300) < 0.5 && Math.abs(m.step - 135) < 0.5 && m.badge.every(Boolean), JSON.stringify({ badge: m.badge }));
    await page.context().close();
  }
  check("from 1440 down to 320 px the step between cards never grows as the width shrinks, and never drops under 16 px", steps.every(([, s], i) => s >= 16 && (i === 0 || s <= steps[i - 1][1] + 0.01)), steps.map(([w, s]) => `${w}:${s.toFixed(1)}`).join(" "));

  // ---- The height is reserved: the same before and after everything has loaded, and while floating ----
  {
    const page = await open(browser, { width: 390, reduced: false });
    const h1 = await page.evaluate(() => document.querySelector(".lp-fan").getBoundingClientRect().height);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1500);
    const after = await page.evaluate(() => ({ h: document.querySelector(".lp-fan").getBoundingClientRect().height, cls: window.__cls, whole: Number.isInteger(document.querySelector(".lp-fan").getBoundingClientRect().height) }));
    check("390 px with motion: the fan's height is reserved (whole pixels, unchanged while it floats), no layout shift", h1 === after.h && after.whole && after.cls < 0.01, JSON.stringify({ h1, ...after }));

    // ---- The float: CSS keyframes on transform only, each card at its own pace, on top of the fan ----
    const f = await page.evaluate(() => {
      const fan = document.querySelector(".lp-fan");
      const anims = [...fan.querySelectorAll(".lp-fan-inner")].map((el) => el.getAnimations()[0]);
      const turns = [...fan.querySelectorAll(".lp-fan-card")].map((c) => getComputedStyle(c).rotate).join(" ");
      return {
        all: fan.getAnimations({ subtree: true }).length,
        css: anims.every((a) => a && a.animationName === "lp-fan-float"),
        durations: anims.map((a) => a.effect.getTiming().duration / 1000),
        delays: anims.map((a) => a.effect.getTiming().delay),
        alternate: anims.every((a) => a.effect.getTiming().direction === "alternate" && a.effect.getTiming().iterations === Infinity),
        easing: anims.every((a) => a.effect.getKeyframes().every((k) => k.easing === "ease-in-out")),
        props: [...new Set(anims.flatMap((a) => a.effect.getKeyframes().flatMap((k) => Object.keys(k).filter((p) => !["offset", "computedOffset", "easing", "composite"].includes(p)))))].join(","),
        turns,
        cardAnims: [...fan.querySelectorAll(".lp-fan-card")].some((c) => c.getAnimations().length > 0),
      };
    });
    check("390 px with motion: five CSS float animations, 5 to 9 s, all different, out of step, ease-in-out, alternate, forever, transform only, on the card's inside (the fan's place untouched)", f.all === 5 && f.css && f.durations.every((d) => d >= 5 && d <= 9) && new Set(f.durations).size === 5 && new Set(f.delays).size === 5 && f.alternate && f.easing && f.props === "transform" && !f.cardAnims, JSON.stringify(f));
    await page.waitForTimeout(600);
    const turns2 = await page.evaluate(() => [...document.querySelectorAll(".lp-fan-card")].map((c) => getComputedStyle(c).rotate).join(" "));
    check("390 px with motion: the cards' turns in the fan stay put while they float", turns2 === f.turns, `${f.turns} / ${turns2}`);

    // ---- Paused off-screen, running again once back ----
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForTimeout(500);
    const off = await page.evaluate(() => [...new Set(document.querySelector(".lp-fan").getAnimations({ subtree: true }).map((a) => a.playState))].join(","));
    await page.evaluate(() => document.querySelector(".lp-fan").scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForTimeout(500);
    const on = await page.evaluate(() => [...new Set(document.querySelector(".lp-fan").getAnimations({ subtree: true }).map((a) => a.playState))].join(","));
    check("390 px with motion: the float pauses when the section is off-screen and runs again when it is back", off === "paused" && on === "running", `${off} / ${on}`);
    await page.context().close();
  }

  // ---- Reduced motion: the same fan, still ----
  {
    const page = await open(browser, { width: 1024, reduced: true });
    const r = await page.evaluate(() => ({ anims: document.querySelector(".lp-fan").getAnimations({ subtree: true }).length, turn: getComputedStyle(document.querySelectorAll(".lp-fan-card")[4]).rotate }));
    check("1024 px reduced motion: nothing floats, the fan is still overlapped and turned", r.anims === 0 && parseFloat(r.turn) > 5, JSON.stringify(r));
    await page.context().close();
  }

  // ---- A picture for screen readers: a labelled list of five sample cards, nothing to focus or press; AA contrast ----
  for (const scheme of ["light", "dark"]) {
    const page = await open(browser, { width: 1024, scheme });
    const a = await page.evaluate(() => {
      const fan = document.querySelector(".lp-fan");
      const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
      const lum = ([r, g, b]) => {
        const f = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const bg = (el) => {
        for (let e = el; e; e = e.parentElement) {
          const c = rgb(getComputedStyle(e).backgroundColor);
          if (c.length >= 3 && (c[3] === undefined || c[3] > 0.99)) return c;
        }
        return [255, 255, 255];
      };
      const texts = [...fan.querySelectorAll("span, p")].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
      const ratios = texts.map((el) => {
        const x = lum(rgb(getComputedStyle(el).color));
        const y = lum(bg(el));
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
      });
      const items = [...fan.children];
      return {
        role: fan.getAttribute("role"),
        label: fan.getAttribute("aria-label"),
        items: items.length,
        listitems: items.every((li) => li.tagName === "LI" && li.getAttribute("role") === "listitem"),
        sample: items.every((li) => [...li.querySelectorAll("span")].some((s) => s.textContent.trim() === "Sample") && li.textContent.includes("Sample University")),
        focusable: fan.querySelectorAll("a, button, input, select, textarea, summary, [tabindex]").length,
        interactive: fan.querySelectorAll("[data-tilt], [data-magnetic], .spotlight-card").length,
        hidden: !!fan.closest("[aria-hidden=true]"),
        live: !!fan.closest("[aria-live]"),
        minContrast: Math.min(...ratios),
        minSize: Math.min(...texts.map((el) => parseFloat(getComputedStyle(el).fontSize))),
      };
    });
    check(`${scheme}: a list "Sample shared materials" of five listitems, each labelled Sample (Sample University), not hidden from screen readers, no live region`, a.role === "list" && a.label === "Sample shared materials" && a.items === 5 && a.listitems && a.sample && !a.hidden && !a.live, JSON.stringify(a));
    check(`${scheme}: nothing in the fan can be focused, pressed or tilted`, a.focusable === 0 && a.interactive === 0, JSON.stringify({ focusable: a.focusable, interactive: a.interactive }));
    check(`${scheme}: every text in the cards is at least 12 px with WCAG AA contrast (4.5:1)`, a.minContrast >= 4.5 && a.minSize >= 12, `${a.minContrast.toFixed(2)}:1, ${a.minSize}px`);
    await page.context().close();
  }

  check("no errors in the pages", pageErrors.length === 0, pageErrors[0]);
} catch (err) {
  error(err);
} finally {
  await browser.close();
  finish();
}
