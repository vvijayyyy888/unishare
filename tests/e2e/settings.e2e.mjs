// Settings, signed out: the Settings item (sidebar, collapsed sidebar, phone menu) and its keyboard
// reach; the sections (list and panel; on phones the list, a section, and back); General's theme,
// text size slider (ARIA, keys, Reset) and font, saved on the device and applied before the app's
// JavaScript runs, falling back when storage is blocked, inside the app only (the landing page keeps
// its design); Account and Feedback sending signed-out visitors to log in; the settings, feedback,
// password and deletion APIs refusing calls without a session; and nothing overflowing at Extra large
// with the widest font. Nothing is submitted and nothing is written to the database.
import { BASE_URL as BASE, reporter } from "../support/env.mjs";
import { launchBrowser, watchErrors } from "../support/browser.mjs";

const { check, error, finish } = reporter();
const pageErrors = [];

async function open(browser, { width = 1280, height = 800, path = "/browse", reduced = true, scheme = "light", storage = null, init = null, blockAppScripts = false } = {}) {
  const phone = width < 768;
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, ...(reduced ? { reducedMotion: "reduce" } : {}), ...(phone ? { isMobile: true, hasTouch: true } : {}) });
  if (storage) {
    await context.addInitScript((s) => {
      try {
        if (!sessionStorage.getItem("seeded")) {
          for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
          sessionStorage.setItem("seeded", "1");
        }
      } catch {}
    }, storage);
  }
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  if (blockAppScripts) await page.route(/\/_next\/static\/chunks\/.*\.js(\?|$)/, (route) => route.abort());
  watchErrors(page, `settings ${width}${path}`, pageErrors);
  await page.goto(`${BASE}${path}`, { waitUntil: "load" });
  return page;
}

/** Waits until React has taken over an element (its props are attached once hydrated). */
const hydrated = (page, selector) =>
  page.waitForFunction((sel) => {
    const el = document.querySelector(sel);
    return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
  }, selector, { timeout: 30000 });

const rootState = (page) =>
  page.evaluate(() => {
    const r = document.documentElement;
    const app = document.querySelector("[data-app] main") ?? document.body;
    return { size: r.dataset.textSize ?? null, font: r.dataset.font ?? null, px: getComputedStyle(r).fontSize, family: getComputedStyle(app).fontFamily, dark: r.classList.contains("dark") };
  });

const slider = (page) =>
  page.evaluate(() => {
    const s = document.querySelector("[role=slider]");
    return s && { now: s.getAttribute("aria-valuenow"), min: s.getAttribute("aria-valuemin"), max: s.getAttribute("aria-valuemax"), text: s.getAttribute("aria-valuetext"), label: document.getElementById(s.getAttribute("aria-labelledby"))?.textContent?.trim() };
  });

/** Tab until `selector` has the focus (at most `max` presses). */
async function tabTo(page, selector, max = 60) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate((sel) => document.activeElement?.matches(sel) ?? false, selector)) return i + 1;
  }
  return 0;
}

function luminance(rgb) {
  const [r, g, b] = (rgb.match(/[\d.]+/g) ?? ["0", "0", "0"]).slice(0, 3).map(Number).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const browser = await launchBrowser();
try {
  // ---- The Settings item: bottom of the sidebar, reachable by keyboard ----
  {
    const page = await open(browser, { path: "/browse" });
    await hydrated(page, "#app-sidebar a[href='/settings']");
    const item = await page.evaluate(() => {
      const a = document.querySelector("#app-sidebar a[href='/settings']");
      const nav = document.querySelector("#app-sidebar nav").getBoundingClientRect();
      const r = a.getBoundingClientRect();
      return { text: a.textContent.trim(), icon: !!a.querySelector("svg"), belowNav: r.top > nav.bottom, nearBottom: innerHeight - r.bottom < 40, left: Math.round(r.left), visible: getComputedStyle(a).visibility };
    });
    check("1280 px: Settings (a gear and its name) sits at the bottom left of the sidebar, under the other items", item.text === "Settings" && item.icon && item.belowNav && item.nearBottom && item.left < 40 && item.visible === "visible", JSON.stringify(item));
    const presses = await tabTo(page, "#app-sidebar a[href='/settings']");
    await page.keyboard.press("Enter");
    await page.waitForURL(`${BASE}/settings`, { timeout: 15000 });
    check("keyboard: Tab reaches Settings in the sidebar and Enter opens /settings", presses > 0, `${presses} presses`);
    await page.context().close();
  }

  // ---- Collapsed sidebar: a rail of icons, each still named, with Settings at its bottom left ----
  {
    const page = await open(browser, { path: "/browse", storage: { "unishare:sidebar": "closed" } });
    await hydrated(page, "#app-sidebar a[href='/settings']");
    const rail = () =>
      page.evaluate(() => {
        const side = document.querySelector("#app-sidebar");
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        const links = [...side.querySelectorAll("nav a, a[href='/settings']")];
        const a = side.querySelector("a[href='/settings']");
        const r = a.getBoundingClientRect();
        const toggle = document.querySelector("button[aria-label='Sidebar control']");
        return {
          width: +(side.getBoundingClientRect().width / rem).toFixed(2),
          names: links.map((l) => l.textContent.trim()),
          labels: links.filter((l) => l.querySelector(".sidebar-label").getBoundingClientRect().width > 1).length,
          icons: links.filter((l) => l.querySelector("svg")).length,
          tips: [...side.querySelectorAll(".sidebar-tip")].filter((t) => getComputedStyle(t).display !== "none").length,
          settings: { left: Math.round(r.left), bottom: Math.round(innerHeight - r.bottom), size: [Math.round(r.width), Math.round(r.height)] },
          tip: a.parentElement.querySelector(".sidebar-tip")?.textContent?.trim(),
          toggle: [toggle?.getAttribute("aria-label"), toggle?.getAttribute("aria-expanded")],
          extras: document.querySelectorAll(".settings-shortcut, .sidebar-peek").length,
        };
      });
    const names = ["Home", "Browse", "Books", "Library", "My uploads", "Upload", "Convert files", "Settings"];
    const s = await rail();
    check(
      "collapsed sidebar: a rail of icons 3.75rem wide (the 7 items and Settings, labels hidden but still their names, each with a tooltip), Settings a 40 px gear at the bottom left, the sidebar control at the top, closed",
      s.width === 3.75 && JSON.stringify(s.names) === JSON.stringify(names) && s.labels === 0 && s.icons === 8 && s.tips === 8 && s.settings.left < 20 && s.settings.bottom < 40 && s.settings.size.join() === "40,40" && s.tip === "Settings" && s.toggle.join() === "Sidebar control,false" && s.extras === 0,
      JSON.stringify(s),
    );
    const presses = await tabTo(page, "#app-sidebar a[href='/settings']");
    await page.waitForTimeout(300);
    const tipShown = await page.evaluate(() => getComputedStyle(document.querySelector("#app-sidebar a[href='/settings']").parentElement.querySelector(".sidebar-tip")).opacity === "1");
    await page.keyboard.press("Enter");
    await page.waitForURL(`${BASE}/settings`, { timeout: 15000 });
    check("collapsed sidebar: the gear is reachable by keyboard, shows its tooltip on focus, and opens Settings", presses > 0 && tipShown, JSON.stringify({ presses, tipShown }));
    await page.click("button[aria-label='Sidebar control']");
    await page.getByRole("menuitemradio", { name: "Expanded", exact: true }).click();
    await page.waitForTimeout(300);
    const e = await rail();
    check("Expanded in the sidebar control brings back the full sidebar (16rem, every label shown, no tooltips)", e.width === 16 && e.labels === 8 && e.tips === 0 && e.toggle.join() === "Sidebar control,false", JSON.stringify(e));
    await page.context().close();
  }

  // ---- Sidebar control: Expanded, Collapsed, or Expand on hover ----
  {
    const page = await open(browser, { path: "/browse" });
    await hydrated(page, "button[aria-label='Sidebar control']");
    const state = () =>
      page.evaluate(() => {
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        return {
          width: +(document.querySelector("#app-sidebar").getBoundingClientRect().width / rem).toFixed(2),
          main: Math.round(document.querySelector("main").getBoundingClientRect().left),
          saved: `${localStorage.getItem("unishare:sidebar")}/${localStorage.getItem("unishare:sidebar-hover")}`,
        };
      });
    const control = page.getByRole("button", { name: "Sidebar control" });
    const pick = async (name) => {
      await control.click();
      await page.getByRole("menuitemradio", { name, exact: true }).click();
    };
    // Where the mouse rests, then the sidebar once its open or close delay has passed.
    const mouseAt = async (x, y) => {
      await page.mouse.move(x, y, { steps: 4 });
      await page.waitForTimeout(400);
      return state();
    };

    await control.click();
    const menu = await page.evaluate(() => [...document.querySelectorAll("[role=menu] [role=menuitemradio]")].map((b) => `${b.textContent.trim()}:${b.getAttribute("aria-checked")}`).join(", "));
    check("sidebar control: at the top, offers Expanded (checked), Collapsed and Expand on hover", menu === "Expanded:true, Collapsed:false, Expand on hover:false", menu);
    await page.keyboard.press("Escape");

    await pick("Expand on hover");
    const rail = await mouseAt(700, 400);
    const over = await mouseAt(30, 300);
    const onControl = await mouseAt(30, 28);
    const away = await mouseAt(700, 400);
    check(
      "Expand on hover: a rail that opens over the page under the mouse (the page doesn't move), stays open on the control and closes when the mouse leaves",
      rail.width === 3.75 && over.width === 16 && over.main === rail.main && onControl.width === 16 && away.width === 3.75 && away.saved === "closed/on",
      JSON.stringify({ rail, over, onControl, away }),
    );

    await page.reload({ waitUntil: "load" });
    await hydrated(page, "button[aria-label='Sidebar control']");
    const reloaded = await mouseAt(700, 400);
    await page.keyboard.press("Control+b");
    const pinned = await mouseAt(700, 400);
    await page.keyboard.press("Control+b");
    await mouseAt(700, 400);
    const again = await mouseAt(30, 300);
    check(
      "the choice is kept after a reload; Ctrl+B expands it for good, and again returns to Expand on hover",
      reloaded.width === 3.75 && pinned.width === 16 && pinned.main > reloaded.main && again.width === 16 && again.main === reloaded.main,
      JSON.stringify({ reloaded, pinned, again }),
    );

    await mouseAt(700, 400);
    await control.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await page.waitForTimeout(400);
    const keyboard = await state();
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    const picked = await state();
    check("keyboard: reaching the rail opens it; the menu opens with Enter and picks with the arrows", keyboard.width === 16 && picked.width === 3.75 && picked.saved === "closed/off", JSON.stringify({ keyboard, picked }));
    const still = await mouseAt(30, 300);
    await pick("Expanded");
    const expanded = await mouseAt(700, 400);
    check("Collapsed stays a rail under the mouse; Expanded is the full sidebar", still.width === 3.75 && expanded.width === 16 && expanded.main > still.main, JSON.stringify({ still, expanded }));
    await page.context().close();
  }

  // ---- Desktop: the sections, the slider, Reset, font and theme ----
  {
    const page = await open(browser, { path: "/settings/general" });
    await hydrated(page, "[role=slider]");
    const layout = await page.evaluate(() => {
      const nav = document.querySelector("nav[aria-label='Settings sections']");
      const links = [...nav.querySelectorAll("a")].map((a) => [a.textContent.trim().split(/\s+/)[0], a.getAttribute("href"), a.getAttribute("aria-current")]);
      const panel = document.querySelector("#general-title").getBoundingClientRect();
      return { h1: document.querySelector("h1")?.textContent?.trim(), links, side: nav.getBoundingClientRect().right <= panel.left, title: document.querySelector("#general-title").textContent.trim(), noSubscription: !/subscription|plan|\bAI\b/i.test(nav.textContent) };
    });
    check(
      "1280 px: Settings has the sections on the left (General, Account, Feedback; no AI or subscription section) and the open one on the right",
      layout.h1 === "Settings" && JSON.stringify(layout.links) === JSON.stringify([["General", "/settings/general", "page"], ["Account", "/settings/account", null], ["Feedback", "/settings/feedback", null]]) && layout.side && layout.title === "General" && layout.noSubscription,
      JSON.stringify(layout),
    );
    let sl = await slider(page);
    check("text size: a slider (role=slider, 0 to 4, now Default, named by its label)", sl && sl.min === "0" && sl.max === "4" && sl.now === "2" && sl.text === "Default" && sl.label === "Text size", JSON.stringify(sl));
    await page.focus("[role=slider]");
    const steps = [];
    for (const key of ["ArrowRight", "End", "Home", "ArrowRight"]) {
      await page.keyboard.press(key);
      await page.waitForTimeout(80);
      const s = await slider(page);
      const r = await rootState(page);
      steps.push(`${key}:${s.text}:${r.size}:${r.px}`);
    }
    check("text size keys: Right to Large (17.92 px), End to Extra large (20 px), Home to Extra small (13.6 px), Right to Small (14.72 px)", steps.join(" ") === "ArrowRight:Large:l:17.92px End:Extra large:xl:20px Home:Extra small:xs:13.6px ArrowRight:Small:s:14.72px", steps.join(" "));
    const note = await page.evaluate(() => document.querySelector("#general-title")?.parentElement?.querySelector("[role=status]")?.textContent?.trim());
    check("a small note confirms the change (signed out: saved on this device)", note === "Saved on this device", note);
    await page.getByRole("button", { name: "Reset to default" }).click();
    await page.waitForTimeout(80);
    sl = await slider(page);
    let root = await rootState(page);
    const resetDisabled = await page.getByRole("button", { name: "Reset to default" }).isDisabled();
    check("Reset to default: back to Default (16 px, no attribute), and the button is disabled", sl.text === "Default" && root.size === null && root.px === "16px" && resetDisabled, JSON.stringify({ sl, root, resetDisabled }));
    await page.selectOption("#font-select", "lora");
    await page.waitForTimeout(150);
    root = await rootState(page);
    check("font: choosing Lora applies it to the app at once", root.font === "lora" && /Lora/.test(root.family), JSON.stringify(root));
    await page.selectOption("#font-select", "default");
    await page.getByText("Dark", { exact: true }).click();
    const dark = (await rootState(page)).dark;
    await page.getByText("Device", { exact: true }).click();
    const device = (await rootState(page)).dark;
    await page.getByText("Light", { exact: true }).click();
    check("theme: Light, Dark and Device switch the page (Device follows the system's light here)", dark === true && device === false && (await rootState(page)).dark === false, JSON.stringify({ dark, device }));
    const ko = await page.evaluate(() => {
      const p = document.querySelector("p[lang=ko]");
      return p ? Math.round(p.getBoundingClientRect().width) : 0;
    });
    check("the preview shows English and Korean text", ko > 100, ko);
    const thumb = await page.evaluate(() => {
      const cs = getComputedStyle(document.querySelector("[role=slider] > span:last-child"));
      return { property: cs.transitionProperty, duration: cs.transitionDuration };
    });
    check("reduced motion: the slider's thumb moves without animating", thumb.property === "none" || thumb.duration === "0s", JSON.stringify(thumb));
    await page.context().close();
  }

  // ---- Saved on the device: after a reload, and applied before any of the app's JavaScript runs ----
  {
    const page = await open(browser, { path: "/settings/general" });
    await hydrated(page, "[role=slider]");
    await page.focus("[role=slider]");
    await page.keyboard.press("End");
    await page.selectOption("#font-select", "mono");
    await page.waitForTimeout(150);
    await page.reload({ waitUntil: "load" });
    await hydrated(page, "[role=slider]");
    const after = { slider: (await slider(page)).text, font: await page.$eval("#font-select", (s) => s.value), root: await rootState(page) };
    check("after a reload: Extra large and JetBrains Mono are still chosen", after.slider === "Extra large" && after.font === "mono" && after.root.px === "20px" && /JetBrains Mono/.test(after.root.family), JSON.stringify(after));
    // Same browser storage, but none of the app's JavaScript may load: only the inline script in <head> runs.
    const noJs = await page.context().newPage();
    await noJs.route(/\/_next\/static\/chunks\/.*\.js(\?|$)/, (route) => route.abort());
    await noJs.goto(`${BASE}/browse`, { waitUntil: "load" });
    const early = await rootState(noJs);
    check("applied before hydration: with the app's JavaScript blocked, the page is already Extra large in JetBrains Mono", early.size === "xl" && early.font === "mono" && early.px === "20px" && /JetBrains Mono/.test(early.family), JSON.stringify(early));
    await noJs.close();
    const landing = await page.context().newPage();
    await landing.goto(`${BASE}/`, { waitUntil: "load" });
    const l = await landing.evaluate(() => ({ px: getComputedStyle(document.documentElement).fontSize, family: getComputedStyle(document.querySelector("#hero-title")).fontFamily }));
    check("the landing page keeps its own design (16 px root, its font) whatever the app's text size and font", l.px === "16px" && !/JetBrains/.test(l.family), JSON.stringify(l));
    await landing.close();
    await page.context().close();
  }

  // ---- Storage blocked: defaults, no errors, still works for the visit ----
  {
    const before = pageErrors.length;
    const page = await open(browser, {
      path: "/settings/general",
      init: () => {
        Object.defineProperty(window, "localStorage", {
          configurable: true,
          get() {
            throw new DOMException("The operation is insecure.", "SecurityError");
          },
        });
      },
    });
    await hydrated(page, "[role=slider]");
    const start = (await slider(page)).text;
    await page.focus("[role=slider]");
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(80);
    const r = await rootState(page);
    check("storage blocked: the defaults show, a change still applies for the visit, and nothing breaks", start === "Default" && r.size === "l" && pageErrors.length === before, JSON.stringify({ start, r, errors: pageErrors.slice(before) }));
    await page.context().close();
  }

  // ---- Phones: the Settings item in the menu, then the list, a section, and back ----
  {
    const page = await open(browser, { width: 390, height: 844, path: "/browse" });
    await hydrated(page, "button[aria-label='Open menu']");
    await page.locator("button[aria-label='Open menu']").tap();
    await page.waitForSelector("dialog.drawer[open]", { timeout: 10000 });
    const inMenu = await page.evaluate(() => {
      const a = document.querySelector("dialog.drawer a[href='/settings']");
      const r = a?.getBoundingClientRect();
      return a ? { text: a.textContent.trim(), nearBottom: innerHeight - r.bottom < 40 } : null;
    });
    await page.locator("dialog.drawer a[href='/settings']").tap();
    await page.waitForURL(`${BASE}/settings`, { timeout: 15000 });
    await hydrated(page, "nav[aria-label='Settings sections'] a");
    const list = await page.evaluate(() => ({
      h1: getComputedStyle(document.querySelector("h1")).position !== "absolute" && document.querySelector("h1").textContent.trim(),
      links: [...document.querySelectorAll("nav[aria-label='Settings sections'] a")].filter((a) => a.getBoundingClientRect().height >= 44).length,
      generalHidden: !document.querySelector("#general-title") || document.querySelector("#general-title").getBoundingClientRect().height === 0,
    }));
    check("390 px: Settings is at the bottom of the menu; /settings shows the title and the three sections (44 px each), not a section", !!inMenu && inMenu.text === "Settings" && inMenu.nearBottom && list.h1 === "Settings" && list.links === 3 && list.generalHidden, JSON.stringify({ inMenu, list }));
    await page.locator("nav[aria-label='Settings sections'] a[href='/settings/general']").tap();
    await page.waitForURL(`${BASE}/settings/general`, { timeout: 15000 });
    const section = await page.evaluate(() => ({
      back: [...document.querySelectorAll("a[href='/settings']")].some((a) => a.getBoundingClientRect().height >= 44 && a.textContent.trim() === "Settings"),
      listHidden: document.querySelector("nav[aria-label='Settings sections']").getBoundingClientRect().height === 0,
      title: document.querySelector("#general-title")?.getBoundingClientRect().height > 0,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    await page.locator("main a[href='/settings']").first().tap();
    await page.waitForURL(`${BASE}/settings`, { timeout: 15000 });
    check("390 px: a section opens on its own screen with a way back to the list (and nothing sideways)", section.back && section.listHidden && section.title && section.overflow <= 0, JSON.stringify(section));
    await page.context().close();
  }

  // ---- Account and Feedback need an account; the APIs refuse calls without a session ----
  {
    const page = await open(browser, { path: "/settings/account" });
    const account = new URL(page.url());
    await page.goto(`${BASE}/settings/feedback`, { waitUntil: "load" });
    const feedback = new URL(page.url());
    check("signed out: Account and Feedback send you to log in (and back afterwards)", account.pathname === "/login" && account.searchParams.get("next") === "/settings/account" && feedback.pathname === "/login" && feedback.searchParams.get("next") === "/settings/feedback", `${account} ${feedback}`);
    await page.context().close();
    const calls = [
      ["GET", "/api/settings", null],
      ["PUT", "/api/settings", { theme: "dark" }],
      ["POST", "/api/feedback", { category: "bug", message: "This should never be stored." }],
      ["POST", "/api/account/password", { currentPassword: "x", newPassword: "longer password" }],
      ["POST", "/api/account/delete", { confirm: "DELETE", password: "x" }],
    ];
    const statuses = [];
    for (const [method, path, body] of calls) {
      const res = await fetch(`${BASE}${path}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      statuses.push(`${method} ${path} ${res.status}`);
    }
    check("without a session, every new API answers 401 (nothing is read, saved, changed or deleted)", statuses.every((s) => s.endsWith(" 401")), statuses.join(", "));
  }

  // ---- Extra large text with the widest font: nothing overflows ----
  const problems = [];
  for (const width of [320, 360, 414, 768, 1440]) {
    for (const path of ["/browse", "/settings/general", "/convert", "/books"]) {
      const page = await open(browser, { width, height: 900, path, storage: { "unishare:text-size": "xl", "unishare:font": "mono" } });
      await page.waitForTimeout(1500);
      const found = await page.evaluate(() => {
        const visible = (el) => {
          const s = getComputedStyle(el);
          const b = el.getBoundingClientRect();
          return s.visibility !== "hidden" && s.display !== "none" && b.width > 0 && b.height > 0 && !el.closest("[aria-hidden=true],.sr-only,[hidden],[inert],dialog:not([open])");
        };
        const name = (el) => `${el.tagName.toLowerCase()}.${(typeof el.className === "string" ? el.className : "").trim().split(/\s+/).slice(0, 2).join(".")} "${(el.textContent ?? "").trim().slice(0, 20)}"`;
        const hasText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        const spill = [...document.querySelectorAll("[data-app] *")]
          .filter((el) => visible(el) && hasText(el) && getComputedStyle(el).overflowX === "visible" && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && !el.closest("pre,code,table,[role=tablist]"))
          .map(name)
          .slice(0, 3);
        return { root: getComputedStyle(document.documentElement).fontSize, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, spill };
      });
      if (found.root !== "20px" || found.overflow > 0 || found.spill.length) problems.push(`${width} ${path}: ${JSON.stringify(found)}`);
      await page.context().close();
    }
  }
  for (const p of problems) console.log(`  overflow or spill: ${p}`);
  check("Extra large with JetBrains Mono at 320, 360, 414, 768 and 1440 px: no sideways scroll and no text spilling out (Browse, Settings, Convert, Books)", problems.length === 0, problems.slice(0, 3).join(" | "));

  // ---- Contrast in light and dark ----
  for (const scheme of ["light", "dark"]) {
    const page = await open(browser, { path: "/settings/general", scheme });
    await hydrated(page, "[role=slider]");
    const c = await page.evaluate(() => {
      const bgOf = (el) => {
        for (let n = el; n; n = n.parentElement) {
          const bg = getComputedStyle(n).backgroundColor;
          if (bg && !/rgba\(0, 0, 0, 0\)|transparent/.test(bg)) return bg;
        }
        return getComputedStyle(document.body).backgroundColor;
      };
      const pick = (sel) => {
        const el = document.querySelector(sel);
        return el ? [getComputedStyle(el).color, bgOf(el)] : null;
      };
      return {
        title: pick("#general-title"),
        help: pick("[aria-label='Appearance'] p.text-muted"),
        group: pick("[aria-label='Appearance'] h3"),
        option: pick("[role=radiogroup] input:checked + span"),
      };
    });
    const ratios = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v ? +contrast(v[0], v[1]).toFixed(2) : null]));
    check(`${scheme}: General's text meets WCAG AA (4.5:1): title, group names, help, the chosen theme`, Object.values(ratios).every((r) => r !== null && r >= 4.5), JSON.stringify(ratios));
    await page.context().close();
  }

  check("no errors in the pages", pageErrors.length === 0, pageErrors[0]);
} catch (err) {
  error(err);
} finally {
  await browser.close();
  finish();
}
