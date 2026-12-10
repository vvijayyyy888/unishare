// "See it up close" on the landing page (/#tour): ten features in a list with an animated
// example each. Desktop (two columns, Up and Down keys) and phones (swipe row, dots,
// Left and Right keys), selection, autoplay and its pauses, the Core concepts chip,
// reduced motion, light and dark, touch targets and layout shift. Needs only the running
// app (no account, no AI).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BASE_URL as BASE, ROOT, reporter } from "../support/env.mjs";
import { launchBrowser, watchErrors } from "../support/browser.mjs";

const { check, error, finish } = reporter();
const pageErrors = [];

const NAMES = ["Browse", "Upload", "Summary", "Quiz", "Mind map", "Core concepts", "AI Tutor", "Library", "Convert", "Public or private"];
const SHEET = "#tour .tour-sheet:not([inert])";
const TABS = `${SHEET} [role=tab]`;

const selected = (page) => page.evaluate((sel) => [...document.querySelectorAll(sel)].findIndex((t) => t.getAttribute("aria-selected") === "true"), TABS);
const clock = (page) => page.evaluate(() => document.querySelector("#tour [role=tab][aria-selected=true] .tour-clock")?.getAnimations()[0]?.playState ?? "none");
const finishClock = (page) => page.evaluate(() => document.querySelector("#tour [role=tab][aria-selected=true] .tour-clock")?.getAnimations()[0]?.finish());
const autoplayLabel = (page) => page.locator(`${SHEET} button[aria-label$='autoplay']:visible`).first().getAttribute("aria-label");
const running = (page) => page.evaluate(() => document.querySelector("#tour-panel").getAnimations({ subtree: true }).filter((a) => a.playState === "running").length);
const visibleCaptions = (page) => page.locator(`${SHEET} .tour-tabs .tour-cap-text:visible`).allTextContents();

/** The real sidebar's item names the scenes show (all but Home), in order, read from its source (components/SidebarNav.tsx). */
const REAL_NAV = (() => {
  const source = readFileSync(join(ROOT, "components", "SidebarNav.tsx"), "utf8");
  const from = source.indexOf("const ITEMS");
  return [...source.slice(from, source.indexOf("];", from)).matchAll(/label:\s*"([^"]+)"/g)].map((m) => m[1]).filter((label) => label !== "Home");
})();
/** The item each scene belongs to: a material opened from Browse keeps Browse highlighted, as in the app. */
const BELONGS_TO = { browse: "Browse", upload: "Upload", summary: "Browse", quiz: "Browse", mindmap: "Browse", concepts: "Browse", tutor: "Browse", library: "Library", convert: "Convert files", visibility: "Browse" };

/** Walks through the ten scenes: each one's sidebar stub must be the real sidebar, its own item highlighted, every label on one line inside it. */
async function sidebarProblems(page, touch) {
  const problems = [];
  for (let i = 0; i < 10; i++) {
    const tab = page.locator(TABS).nth(i);
    await (touch ? tab.tap() : tab.click());
    await page.waitForTimeout(350);
    const got = await page.evaluate(() => {
      const side = document.querySelector("#tour-panel .sc-side");
      const items = [...side.querySelectorAll(".sc-nav")].map((n) => {
        const range = document.createRange();
        range.selectNodeContents([...n.childNodes].find((c) => c.nodeType === 3));
        const text = range.getBoundingClientRect();
        return { label: n.textContent.trim(), active: n.hasAttribute("data-active"), onOneLine: text.height < parseFloat(getComputedStyle(n).fontSize) * 1.9, inside: text.right <= n.getBoundingClientRect().right + 0.5 };
      });
      return { feature: document.querySelector("#tour-panel").dataset.feature, items, overflows: side.scrollWidth > side.clientWidth };
    });
    const highlighted = got.items.filter((x) => x.active).map((x) => x.label);
    if (JSON.stringify(got.items.map((x) => x.label)) !== JSON.stringify(REAL_NAV)) problems.push(`${got.feature}: items ${got.items.map((x) => x.label).join("|")}`);
    else if (highlighted.length !== 1 || highlighted[0] !== BELONGS_TO[got.feature]) problems.push(`${got.feature}: highlighted ${highlighted.join("|") || "nothing"}`);
    else if (got.overflows || got.items.some((x) => !x.onOneLine || !x.inside)) problems.push(`${got.feature}: a label wraps or overflows`);
  }
  return problems;
}

/** A page on the landing page with the tour loaded and the pointer out of the way. */
async function open(browser, options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  watchErrors(page, `tour ${options.viewport?.width}`, pageErrors);
  await page.goto(`${BASE}/`);
  await page.evaluate(() => document.querySelector("#tour").scrollIntoView());
  await page.waitForSelector(`${TABS}`, { timeout: 30000 });
  if (!options.hasTouch) await page.mouse.move(2, 2);
  await page.waitForTimeout(400);
  return page;
}

/** WCAG contrast of two computed colours ("rgb(…)" or "rgba(…)"); null if the format is unknown. */
const contrast = (a, b) => {
  const parse = (c) => c.match(/rgba?\(([^)]+)\)/)?.[1].split(/[ ,/]+/).slice(0, 3).map(Number);
  const lum = (rgb) => {
    const [r, g, bl] = rgb.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const x = parse(a);
  const y = parse(b);
  if (!x || !y || x.some(Number.isNaN) || y.some(Number.isNaN)) return null;
  const [hi, lo] = [lum(x), lum(y)].sort((m, n) => n - m);
  return (hi + 0.05) / (lo + 0.05);
};

const browser = await launchBrowser();
try {
  // ---- Desktop (1280 px) ----
  const d = await open(browser, { viewport: { width: 1280, height: 900 } });
  const names = await d.locator(TABS).allTextContents();
  check("the panel lists the 10 features in order", names.length === 10 && names.every((n, i) => n.trim() === NAMES[i]), JSON.stringify(names));
  const captions = await visibleCaptions(d);
  check("only the active feature's caption is visible: a bold lead word, then plain sentences", captions.length === 1 && captions[0].startsWith("Browse. Search by university, course, professor and year"), JSON.stringify(captions));
  const aria = await d.evaluate(() => {
    const list = document.querySelector("#tour .tour-sheet:not([inert]) [role=tablist]");
    const tabs = [...list.querySelectorAll("[role=tab]")];
    const panel = document.querySelector("#tour-panel");
    return {
      orientation: list.getAttribute("aria-orientation"),
      controls: tabs.every((t) => t.getAttribute("aria-controls") === "tour-panel"),
      roving: tabs.map((t) => t.tabIndex).join(),
      labelledby: panel.getAttribute("aria-labelledby"),
      role: panel.getAttribute("role"),
      lead: getComputedStyle(document.querySelector("#tour .tour-tabs .tour-cap[data-open] b")).fontWeight,
    };
  });
  check("tablist: vertical, tabs control the tabpanel, roving tabindex, the panel is labelled by the active tab", aria.orientation === "vertical" && aria.controls && aria.roving === "0,-1,-1,-1,-1,-1,-1,-1,-1,-1" && aria.labelledby === "tour-tab-browse" && aria.role === "tabpanel" && Number(aria.lead) >= 600, JSON.stringify(aria));
  const geo = await d.evaluate(() => {
    const r = (sel) => document.querySelector(sel).getBoundingClientRect();
    const sheet = getComputedStyle(document.querySelector("#tour .tour-sheet"));
    const left = r("#tour .tour-left");
    const stage = r("#tour .tour-stagecol");
    const canvas = r("#tour-panel .sc-canvas");
    const title = getComputedStyle(document.querySelector("#tour .tour-tab"));
    return {
      radius: sheet.borderTopLeftRadius,
      border: sheet.borderTopWidth,
      leftShare: left.width / (left.width + stage.width),
      stageRight: stage.left > left.left,
      aspect: canvas.width / canvas.height,
      titleSize: title.fontSize,
      titleWeight: title.fontWeight,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      transition: getComputedStyle(document.querySelector("#tour .tour-cap")).transitionProperty,
      heading: document.querySelector("#tour-title")?.textContent,
      align: getComputedStyle(document.querySelector("#tour-title")).textAlign,
    };
  });
  check("desktop: heading 'See it up close.' centred like every section's; sheet 32 px radius with a thin border; list about 40 %, stage 16:11 on the right", geo.heading === "See it up close." && geo.align === "center" && geo.radius === "32px" && geo.border === "1px" && geo.leftShare > 0.36 && geo.leftShare < 0.44 && geo.stageRight && Math.abs(geo.aspect - 16 / 11) < 0.02, JSON.stringify(geo));
  check("desktop: titles about 17 px, weight 600; captions open with a grid-rows transition; no sideways scroll", geo.titleSize === "17px" && geo.titleWeight === "600" && geo.transition.includes("grid-template-rows") && geo.overflow <= 0, JSON.stringify(geo));

  // The sheet keeps its height whichever feature is open (no layout shift under it).
  const heights = [];
  for (let i = 0; i < 10; i++) {
    await d.locator(TABS).nth(i).click();
    await d.waitForTimeout(320);
    heights.push(Math.round(await d.evaluate(() => document.querySelector("#tour").getBoundingClientRect().height)));
  }
  check("the section's height is the same for all 10 features", Math.max(...heights) - Math.min(...heights) <= 1, heights.join());
  const sidebarsDesktop = await sidebarProblems(d, false);
  check("every scene's sidebar is the real sidebar without Home (6 items, same order), its own item highlighted, each label on one line (1280 px)", REAL_NAV.length === 6 && sidebarsDesktop.length === 0, sidebarsDesktop.join("; "));
  check("only one caption is visible for every feature (the last: Public or private)", (await visibleCaptions(d)).length === 1, JSON.stringify(await visibleCaptions(d)));

  // Choosing a feature.
  await d.locator(TABS).nth(3).click();
  await d.waitForTimeout(400);
  check("clicking a feature makes it active and shows its scene", (await selected(d)) === 3 && (await d.getAttribute("#tour-panel", "data-feature")) === "quiz" && (await visibleCaptions(d))[0]?.startsWith("Quiz."), `${await selected(d)} ${await d.getAttribute("#tour-panel", "data-feature")}`);
  check("…and stops autoplay moving on until Play is pressed", (await autoplayLabel(d)) === "Start autoplay", await autoplayLabel(d));
  const fade = await d.evaluate(() => ({ name: getComputedStyle(document.querySelector("#tour-panel .tour-fade")).animationName, ms: getComputedStyle(document.querySelector("#tour-panel .tour-fade")).animationDuration }));
  check("changing the feature fades the scene in (opacity only, 250 ms)", fade.name === "tour-fade" && fade.ms === "0.25s", JSON.stringify(fade));
  await d.click(`${SHEET} button[aria-label='Next feature']`);
  const afterNext = await selected(d);
  await d.click(`${SHEET} button[aria-label='Previous feature']`);
  const afterPrev = await selected(d);
  await d.locator(TABS).nth(0).click();
  await d.click(`${SHEET} button[aria-label='Previous feature']`);
  const wrapped = await selected(d);
  await d.click(`${SHEET} button[aria-label='Next feature']`);
  const wrappedBack = await selected(d);
  check("the Up and Down buttons move through the features and wrap at the ends", afterNext === 4 && afterPrev === 3 && wrapped === 9 && wrappedBack === 0, `${afterNext} ${afterPrev} ${wrapped} ${wrappedBack}`);

  // Keyboard: Up and Down, Home, End, Space and Enter; focus rings.
  await d.locator(TABS).nth(2).click();
  await d.keyboard.press("ArrowDown");
  const kDown = { sel: await selected(d), focus: await d.evaluate(() => document.activeElement?.getAttribute("aria-selected")) };
  await d.keyboard.press("ArrowUp");
  const kUp = await selected(d);
  await d.keyboard.press("ArrowRight");
  const kRight = await selected(d);
  await d.keyboard.press("End");
  const kEnd = await selected(d);
  await d.keyboard.press("ArrowDown");
  const kWrap = await selected(d);
  await d.keyboard.press("Home");
  const kHome = await selected(d);
  check("desktop keys: Down and Up move the selection (focus follows), Left and Right don't, Home and End jump, Down wraps", kDown.sel === 3 && kDown.focus === "true" && kUp === 2 && kRight === 2 && kEnd === 9 && kWrap === 0 && kHome === 0, JSON.stringify({ kDown, kUp, kRight, kEnd, kWrap, kHome }));
  await d.locator(TABS).nth(5).focus();
  await d.keyboard.press("Space");
  const kSpace = await selected(d);
  await d.locator(TABS).nth(6).focus();
  await d.keyboard.press("Enter");
  const kEnter = await selected(d);
  check("Space and Enter activate the focused feature", kSpace === 5 && kEnter === 6, `${kSpace} ${kEnter}`);
  const ring = await d.evaluate(() => {
    const s = getComputedStyle(document.activeElement);
    return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
  });
  check("keyboard focus is clearly visible (a 2 px outline)", ring.style !== "none" && ring.width >= 2, JSON.stringify(ring));

  // Core concepts: tap a concept to reveal its explanation.
  await d.locator(TABS).nth(5).click();
  await d.waitForSelector("#tour-panel [data-t='concept-1']");
  await d.waitForTimeout(400);
  await d.click("#tour-panel [data-t='concept-1']");
  await d.waitForTimeout(450);
  const c1 = await d.evaluate(() => ({ expanded: document.querySelector("[data-t='concept-1']").getAttribute("aria-expanded"), shown: document.querySelector("#concept-1-why")?.hasAttribute("data-open"), text: document.querySelector("#concept-1-why")?.textContent ?? "", other: document.querySelector("#concept-0-why")?.hasAttribute("data-open") }));
  check("Core concepts: tapping a concept reveals its explanation (and only that one)", c1.expanded === "true" && c1.shown && c1.text.includes("The extra satisfaction") && !c1.other, JSON.stringify(c1));
  check("…and autoplay stays paused while they use it", (await autoplayLabel(d)) === "Start autoplay");
  await d.click("#tour-panel [data-t='concept-0']");
  await d.waitForTimeout(450);
  const c0 = await d.evaluate(() => ({ first: document.querySelector("#concept-0-why")?.hasAttribute("data-open"), second: document.querySelector("#concept-1-why")?.hasAttribute("data-open") }));
  await d.click("#tour-panel [data-t='concept-0']");
  await d.waitForTimeout(450);
  const closed = await d.evaluate(() => document.querySelector("#concept-0-why")?.hasAttribute("data-open"));
  check("Core concepts: another tap switches, the same tap hides again", c0.first && !c0.second && closed === false, JSON.stringify({ c0, closed }));
  await d.context().close();

  // ---- Autoplay: advances, pauses, resumes (fresh page so autoplay is on) ----
  const a = await open(browser, { viewport: { width: 1280, height: 900 } });
  check("autoplay starts on (Pause is offered) with the first feature active", (await autoplayLabel(a)) === "Pause autoplay" && (await selected(a)) === 0 && (await clock(a)) === "running", `${await autoplayLabel(a)} ${await selected(a)} ${await clock(a)}`);
  await finishClock(a);
  await a.waitForTimeout(350);
  check("autoplay: when a scene has played once, the next feature becomes active", (await selected(a)) === 1, await selected(a));
  await a.click(`${SHEET} button[aria-label='Pause autoplay']`);
  await finishClock(a);
  await a.waitForTimeout(500);
  check("Pause stops autoplay moving on (the scene still plays to its end)", (await selected(a)) === 1 && (await autoplayLabel(a)) === "Start autoplay", `${await selected(a)} ${await autoplayLabel(a)}`);
  await a.click(`${SHEET} button[aria-label='Start autoplay']`);
  await a.waitForTimeout(400);
  check("Play carries on with the next feature", (await selected(a)) === 2 && (await autoplayLabel(a)) === "Pause autoplay", `${await selected(a)} ${await autoplayLabel(a)}`);
  check("…and autoplay really runs although the pointer is still over the sheet and the button has focus", (await clock(a)) === "running", await clock(a));
  const status = await a.locator(`${SHEET} [role=status]`).textContent();
  check("the autoplay state is announced when it changes", status.includes("Autoplay on"), status);
  // Pauses: focus inside, hover over the sheet, tab hidden, scrolled away.
  await a.mouse.move(2, 2);
  await a.locator("#tour-panel").focus();
  await a.keyboard.press("Shift+Tab");
  await a.waitForTimeout(300);
  const focusPaused = await clock(a);
  await a.evaluate(() => document.activeElement.blur());
  await a.waitForTimeout(300);
  const focusFree = await clock(a);
  check("autoplay pauses while keyboard focus is inside the sheet, and goes on when it leaves", focusPaused === "paused" && focusFree === "running", `${focusPaused} ${focusFree}`);
  await a.context().close();

  // ---- Reduced motion ----
  const r = await open(browser, { viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  await r.waitForTimeout(5000);
  const calm = await r.evaluate(() => ({ cap: getComputedStyle(document.querySelector("#tour .tour-cap")).transitionDuration, fade: getComputedStyle(document.querySelector("#tour-panel .tour-fade")).animationName, running: document.querySelector("#tour-panel").getAnimations({ subtree: true }).filter((x) => x.playState === "running").length, clock: !!document.querySelector("#tour .tour-clock") }));
  check("reduced motion: no autoplay (still on the first feature after 5 s), no animated height or cross-fade, no clock line", (await selected(r)) === 0 && calm.running === 0 && calm.cap === "0s" && calm.fade === "none" && !calm.clock, JSON.stringify(calm));
  await r.locator(TABS).nth(2).click();
  await r.waitForTimeout(150);
  const instant = { sel: await selected(r), caps: await visibleCaptions(r) };
  check("reduced motion: choosing a feature changes at once; Replay (not Play) is offered", instant.sel === 2 && instant.caps.length === 1 && instant.caps[0].startsWith("Summary.") && (await r.locator(`${SHEET} button[aria-label='Replay this example']:visible`).count()) === 1 && (await r.locator(`${SHEET} button[aria-label$='autoplay']:visible`).count()) === 0, JSON.stringify(instant));
  await r.click(`${SHEET} button[aria-label='Replay this example']:visible`);
  await r.waitForTimeout(300);
  check("reduced motion: Replay plays the scene once", (await running(r)) > 0, await running(r));
  await r.context().close();

  // ---- Light and dark: contrast and a theme switch ----
  for (const scheme of ["light", "dark"]) {
    const p = await open(browser, { viewport: { width: 1280, height: 900 }, colorScheme: scheme });
    const colours = () =>
      p.evaluate(() => {
        const css = (sel, prop) => getComputedStyle(document.querySelector(sel))[prop];
        return { sheet: css("#tour .tour-sheet", "backgroundColor"), caption: css("#tour .tour-cap[data-open] .tour-cap-text", "color"), title: css("#tour .tour-tab[aria-selected=true]", "color"), pill: css("#tour .tour-tab[aria-selected=true]", "backgroundColor"), idle: css("#tour .tour-tab[aria-selected=false]", "color") };
      });
    const c = await colours();
    const ratios = [contrast(c.caption, c.sheet), contrast(c.title, c.pill), contrast(c.idle, c.sheet)];
    check(`${scheme} mode: caption, titles and the active pill meet WCAG AA contrast (4.5:1)`, ratios.every((x) => x !== null && x >= 4.5), `${ratios.map((x) => x?.toFixed(1)).join(" / ")} ${JSON.stringify(c)}`);
    if (scheme === "light") {
      await p.evaluate(() => {
        document.documentElement.classList.add("dark");
        document.documentElement.style.colorScheme = "dark";
      });
      await p.waitForTimeout(300);
      const after = await colours();
      const ratiosAfter = [contrast(after.caption, after.sheet), contrast(after.title, after.pill)];
      check("switching the theme while the panel is open recolours it (still AA)", after.sheet !== c.sheet && ratiosAfter.every((x) => x !== null && x >= 4.5), `${after.sheet} vs ${c.sheet}; ${ratiosAfter.map((x) => x?.toFixed(1)).join(" / ")}`);
    }
    await p.context().close();
  }

  // ---- Every width: no sideways page scroll; the layout follows the width ----
  for (const width of [360, 390, 768, 1440]) {
    const p = await open(browser, { viewport: { width, height: 900 }, ...(width < 768 ? { isMobile: true, hasTouch: true } : {}) });
    const m = await p.evaluate(() => {
      const r = (sel) => document.querySelector(sel).getBoundingClientRect();
      const sheet = r("#tour .tour-sheet");
      return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, within: sheet.left >= 0 && sheet.right <= innerWidth, stageAbove: r("#tour .tour-stagecol").bottom <= r("#tour .tour-tabs").top + 1, stageRight: r("#tour .tour-stagecol").left > r("#tour .tour-left").left, radius: getComputedStyle(document.querySelector("#tour .tour-sheet")).borderTopLeftRadius };
    });
    const wide = width >= 768;
    check(`${width} px: no sideways scroll, sheet inside the window, ${wide ? "list left of the stage, 32 px radius" : "stage above the row, 24 px radius"}`, m.overflow <= 0 && m.within && (wide ? m.stageRight && m.radius === "32px" : m.stageAbove && m.radius === "24px"), JSON.stringify(m));
    await p.context().close();
  }

  // ---- The scenes' sidebars on the narrowest phone (360 px): the same, still on one line ----
  const narrow = await open(browser, { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  const sidebarsPhone = await sidebarProblems(narrow, true);
  check("every scene's sidebar is the real sidebar, its own item highlighted, each label on one line (360 px)", sidebarsPhone.length === 0, sidebarsPhone.join("; "));
  await narrow.context().close();

  // ---- Phones (390 px, touch) ----
  const ph = await open(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const row = await ph.evaluate(() => {
    const list = document.querySelector("#tour .tour-tabs");
    const s = getComputedStyle(list);
    return { scrolls: list.scrollWidth > list.clientWidth, snap: s.scrollSnapType, bar: s.scrollbarWidth, overflowX: s.overflowX, orientation: list.getAttribute("aria-orientation"), doc: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  check("phone: the row of pills scrolls sideways (x scroll-snap, proximity, no scrollbar) and the page doesn't; orientation is horizontal", row.scrolls && /^x( proximity)?$/.test(row.snap) && row.bar === "none" && row.overflowX === "auto" && row.orientation === "horizontal" && row.doc <= 0, JSON.stringify(row));
  const phoneCaps = await ph.evaluate(() => ({ visible: [...document.querySelectorAll("#tour .tour-phone-caption p")].filter((p) => getComputedStyle(p).visibility === "visible").map((p) => p.textContent), size: getComputedStyle(document.querySelector("#tour .tour-phone-caption p")).fontSize, rowCaps: [...document.querySelectorAll("#tour .tour-cap")].every((c) => getComputedStyle(c).display === "none"), buttons: getComputedStyle(document.querySelector("#tour .tour-buttons")).display, dots: document.querySelectorAll("#tour .tour-dot").length }));
  check("phone: only the active caption is shown below the row (15 px); one dot per feature; no Up and Down buttons", phoneCaps.visible.length === 1 && phoneCaps.visible[0].startsWith("Browse.") && phoneCaps.size === "15px" && phoneCaps.rowCaps && phoneCaps.buttons === "none" && phoneCaps.dots === 10, JSON.stringify(phoneCaps));

  const pillVisible = (p) =>
    p.evaluate(() => {
      const list = document.querySelector("#tour .tour-tabs").getBoundingClientRect();
      const tab = document.querySelector("#tour [role=tab][aria-selected=true]").getBoundingClientRect();
      return tab.left >= list.left - 1 && tab.right <= list.right + 1;
    });
  const seenHidden = [];
  for (const i of [3, 7, 9, 1, 5]) {
    await ph.locator(TABS).nth(i).tap();
    await ph.waitForTimeout(700);
    if ((await selected(ph)) !== i || !(await pillVisible(ph))) seenHidden.push(i);
  }
  check("phone: tapping a pill selects it and it is always scrolled into view", seenHidden.length === 0, seenHidden.join());
  const dotHidden = [];
  for (const i of [8, 2, 6, 0]) {
    await ph.locator("#tour .tour-dot").nth(i).tap();
    await ph.waitForTimeout(700);
    if ((await selected(ph)) !== i || !(await pillVisible(ph))) dotHidden.push(i);
  }
  const dots = await ph.evaluate(() => [...document.querySelectorAll("#tour .tour-dot i")].map((i) => Math.round(i.getBoundingClientRect().width)));
  check("phone: tapping a dot selects that feature (pill in view); the active dot is stretched", dotHidden.length === 0 && dots[0] > dots[1] * 2, `${dotHidden.join()} ${dots.join()}`);

  // Swiping the row (real touch events): it scrolls without changing the feature, and while autoplay is on
  // it is frozen as long as the finger is on the row.
  await ph.locator(TABS).nth(0).tap();
  await ph.waitForTimeout(400);
  const box = await ph.locator("#tour .tour-tabs").boundingBox();
  const y = Math.round(box.y + box.height / 2);
  const cdp = await ph.context().newCDPSession(ph);
  const touch = (type, x) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  /** Puts a finger down, drags left and (unless told to hold) lifts it; returns the clock's state with the finger still down. */
  const swipe = async (from, to, holdAfter = 0) => {
    await touch("touchStart", from);
    for (let i = 1; i <= 12; i++) {
      await touch("touchMove", Math.round(from + ((to - from) * i) / 12));
      await ph.waitForTimeout(16);
    }
    await ph.waitForTimeout(250);
    const during = await clock(ph);
    await touch("touchEnd");
    await ph.waitForTimeout(holdAfter);
    return during;
  };
  const rowLeft = () => ph.evaluate(() => document.querySelector("#tour .tour-tabs").scrollLeft);
  const left0 = await rowLeft();
  const offDuring = await swipe(300, 110, 900); // autoplay is off (a feature was chosen): the scene runs on
  const swiped = { left: await rowLeft(), sel: await selected(ph) };
  check("phone: swiping the row scrolls it without changing the feature", swiped.left > left0 + 20 && swiped.sel === 0, JSON.stringify({ left0, ...swiped }));
  await ph.locator(`${SHEET} button[aria-label='Start autoplay']:visible`).tap();
  await ph.waitForTimeout(300);
  const onDuring = await swipe(110, 300, 1300);
  const onAfter = await clock(ph);
  check("phone: while the finger is on the row autoplay is frozen, and it goes on afterwards (when autoplay is off the scene isn't frozen)", offDuring === "running" && onDuring === "paused" && onAfter === "running", JSON.stringify({ offDuring, onDuring, onAfter }));

  // Autoplay moves the pills along: the active one is centred or at least in view each time.
  const lost = [];
  for (let i = 0; i < 11; i++) {
    await finishClock(ph);
    await ph.waitForTimeout(800);
    if (!(await pillVisible(ph))) lost.push(await selected(ph));
  }
  check("phone: during autoplay the active pill is scrolled into view at every change (11 changes, wrapping)", lost.length === 0, lost.join());

  // Keys on a phone are horizontal.
  await ph.locator(TABS).nth(4).focus();
  await ph.keyboard.press("Space");
  await ph.keyboard.press("ArrowRight");
  const pr = await selected(ph);
  await ph.keyboard.press("ArrowDown");
  const pd = await selected(ph);
  await ph.keyboard.press("ArrowLeft");
  const pl = await selected(ph);
  await ph.keyboard.press("End");
  const pe = await selected(ph);
  await ph.keyboard.press("Home");
  const ph0 = await selected(ph);
  check("phone keys: Left and Right move the selection, Up and Down don't, Home and End jump", pr === 5 && pd === 5 && pl === 4 && pe === 9 && ph0 === 0, JSON.stringify({ pr, pd, pl, pe, ph0 }));

  // Touch targets.
  const sizes = await ph.evaluate(() => {
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.width), Math.round(r.height)];
    };
    return { pills: [...document.querySelectorAll("#tour .tour-tab")].map(box), toggle: box(document.querySelector("#tour .tour-dots .tour-round")), dots: [...document.querySelectorAll("#tour .tour-dot")].map(box) };
  });
  check("phone touch targets: pills and Play/Pause at least 44 × 44; dots 44 px tall (24 px or more wide)", sizes.pills.every(([w, h]) => w >= 44 && h >= 44) && sizes.toggle[0] >= 44 && sizes.toggle[1] >= 44 && sizes.dots.every(([w, h]) => w >= 24 && h >= 44), JSON.stringify(sizes).slice(0, 220));
  const phoneHeights = [];
  for (let i = 0; i < 10; i++) {
    await ph.locator("#tour .tour-dot").nth(i).tap();
    await ph.waitForTimeout(150);
    phoneHeights.push(Math.round(await ph.evaluate(() => document.querySelector("#tour").getBoundingClientRect().height)));
  }
  check("phone: the section's height is the same for all 10 features (no layout shift)", Math.max(...phoneHeights) - Math.min(...phoneHeights) <= 1, phoneHeights.join());
  await ph.context().close();

  // Desktop touch targets.
  const dk = await open(browser, { viewport: { width: 1280, height: 900 } });
  const dsizes = await dk.evaluate(() => [...document.querySelectorAll("#tour .tour-tab, #tour .tour-buttons .tour-round")].map((el) => Math.round(Math.min(el.getBoundingClientRect().width, el.getBoundingClientRect().height))));
  check("desktop: rows and the round buttons are at least 44 px", dsizes.length === 13 && dsizes.every((n) => n >= 44), dsizes.join());
  await dk.context().close();

  check("no errors in the pages", pageErrors.length === 0, pageErrors[0]);
} catch (err) {
  error(err);
} finally {
  await browser.close();
  finish();
}
