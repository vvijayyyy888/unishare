"use client";

import { useEffect, useRef } from "react";

/**
 * The dot grid behind the hero: an even grid of soft purple glows that swell in a slow, calm wave.
 *
 * - Two travelling sine waves cross the grid, each in its own direction at its own pace (about 9 and
 *   12 seconds a cycle, 7 and 3 px up and down). A dot rises and brightens a little as a crest passes.
 * - The pointer (mouse, pen or finger) drops a gentle ripple that spreads outward and fades. At most
 *   8 are alive at once and a moving mouse makes one every quarter second at most.
 * - Every dot is one drawImage of a glow sprite made once on an offscreen canvas (core #A78BFA, glow
 *   #7C3AED, fading to transparent): no shadowBlur, no filter, no per-dot gradient. The wave is plain
 *   arithmetic on typed arrays, so a frame allocates nothing.
 * - One requestAnimationFrame loop drives it all, with delta time: 60 frames a second at most, 30 on
 *   phones (under 768 px), where the grid also has 40% fewer dots. The pixel ratio is capped at 2.
 * - Nothing runs while the hero is off-screen or the tab is hidden.
 * - Prefers-reduced-motion: no movement and no ripple; the still grid and its glow are drawn once.
 * - The canvas sits behind the hero's text, which has no box or dimming over it (a soft shadow, in landing.css).
 */

const CELL = 24; // px between dots
const CELL_PHONE = 31; // 24 / sqrt(0.6): the same grid with 40% fewer dots
const PHONE = "(max-width: 767.98px)";
const FRAME_MS = 1000 / 60;
const FRAME_MS_PHONE = 1000 / 30;
const GLOW_R = 7; // px: the glow's radius, about 3.5 times the dot's 2 px width
const REST = 0.6; // the core's opacity
const SWING = 0.3; // share of that opacity the wave adds at a crest and takes away in a trough
const TAU = Math.PI * 2;

// The waves. Wavelength is a share of the canvas width, so a crest takes about 10 s (wave 1) and
// 20 s (wave 2) to cross a desktop hero, and the phone's smaller hero gets proportionally shorter waves.
const WAVE_1 = { angle: (18 * Math.PI) / 180, wavelength: 0.85, period: 9000, lift: 7 }; // towards the right, a little down
const WAVE_2 = { angle: (152 * Math.PI) / 180, wavelength: 0.6, period: 12000, lift: 3 }; // towards the left, a little down
const LIFT_MAX = WAVE_1.lift + WAVE_2.lift;

// A ripple: a ring that spreads from the pointer at RIPPLE_SPEED, RIPPLE_RING px wide, gone after RIPPLE_LIFE s.
const RIPPLES = 8;
const RIPPLE_SPEED = 130; // px a second
const RIPPLE_RING = 44; // px
const RIPPLE_LIFE = 2.8; // s
const RIPPLE_LIFT = 6; // px up and down at the ring
const RIPPLE_EVERY_MS = 260;
const RIPPLE_EVERY_PX = 48;

type Palette = { core: string; glow: string; peak: number };
const DARK: Palette = { core: "167,139,250", glow: "124,58,237", peak: 0.5 };
const LIGHT: Palette = { core: "167,139,250", glow: "124,58,237", peak: 0.3 };

/** One dot at full strength: a 1 px core, then a glow that eases to nothing at GLOW_R. Drawn with globalAlpha for the rest state. */
function makeSprite(dpr: number, p: Palette): HTMLCanvasElement {
  const size = Math.ceil((GLOW_R * 2 + 2) * dpr);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) return c;
  const mid = size / 2;
  const grad = g.createRadialGradient(mid, mid, 0, mid, mid, GLOW_R * dpr);
  const core = 1 / GLOW_R;
  grad.addColorStop(0, `rgba(${p.core},1)`);
  grad.addColorStop(core, `rgba(${p.core},1)`);
  // From just outside the core to the edge: smoothstep, so it starts and ends flat (no ring, no edge).
  const from = core + 0.13;
  for (let k = 0; k <= 8; k++) {
    const s = k / 8;
    const a = p.peak * (1 - s * s * (3 - 2 * s));
    grad.addColorStop(from + s * (1 - from), `rgba(${p.glow},${a.toFixed(4)})`);
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

/** Each dot's place on the grid, its fade, and where it sits along each wave (radians). */
type Dots = { n: number; x: Float32Array; y: Float32Array; fade: Float32Array; p1: Float32Array; p2: Float32Array };

/** An even grid inside a w x h box with the fade of the CSS grid it replaced: full to 25% of an ellipse 70% x 70% at (50%, 38%), none from 75%. */
function layOut(w: number, h: number, cell: number): Dots {
  const max = (Math.ceil(w / cell) + 1) * (Math.ceil(h / cell) + 1);
  const dots: Dots = { n: 0, x: new Float32Array(max), y: new Float32Array(max), fade: new Float32Array(max), p1: new Float32Array(max), p2: new Float32Array(max) };
  const k1 = TAU / (WAVE_1.wavelength * w);
  const k2 = TAU / (WAVE_2.wavelength * w);
  const [c1, s1] = [Math.cos(WAVE_1.angle), Math.sin(WAVE_1.angle)];
  const [c2, s2] = [Math.cos(WAVE_2.angle), Math.sin(WAVE_2.angle)];
  for (let j = 0; j * cell < h; j++) {
    for (let i = 0; i * cell < w; i++) {
      const x = cell / 2 + i * cell;
      const y = cell / 2 + j * cell;
      const d = Math.hypot((x - 0.5 * w) / (0.7 * w), (y - 0.38 * h) / (0.7 * h));
      const fade = d <= 0.25 ? 1 : d >= 0.75 ? 0 : (0.75 - d) * 2;
      if (fade < 0.01) continue;
      const k = dots.n++;
      dots.x[k] = x;
      dots.y[k] = y;
      dots.fade[k] = fade;
      dots.p1[k] = (x * c1 + y * s1) * k1;
      dots.p2[k] = (x * c2 + y * s2) * k2;
    }
  }
  return dots;
}

export default function DotField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const area: HTMLElement = canvas.closest("section") ?? canvas.parentElement ?? canvas;
    const root = document.documentElement;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const phone = matchMedia(PHONE);

    let dpr = 1;
    let w = 0;
    let h = 0;
    let cell = CELL;
    let sprite: HTMLCanvasElement | null = null;
    let dots = layOut(0, 0, CELL);
    let onScreen = typeof IntersectionObserver === "undefined";
    let raf = 0;
    let lastFrame = 0;
    let clock = 0; // ms the animation has run (not the wall clock: it doesn't jump after a pause)

    // Ripples: where and when each began and how strong, in a ring buffer; and the live ones' numbers for one frame.
    const rx = new Float32Array(RIPPLES);
    const ry = new Float32Array(RIPPLES);
    const rs = new Float32Array(RIPPLES);
    const rt = new Float64Array(RIPPLES).fill(-1e12);
    const ox = new Float32Array(RIPPLES);
    const oy = new Float32Array(RIPPLES);
    const rad = new Float32Array(RIPPLES);
    const amp = new Float32Array(RIPPLES);
    let nextRipple = 0;
    let lastSpawn = -1e9;
    let lastX = -1e9;
    let lastY = -1e9;

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!sprite) return;
      const live = !calm.matches;
      const { n, x, y, fade, p1, p2 } = dots;
      const size = sprite.width;
      const t1 = (TAU * clock) / WAVE_1.period;
      const t2 = (TAU * clock) / WAVE_2.period;
      let m = 0;
      if (live) {
        for (let i = 0; i < RIPPLES; i++) {
          const age = (clock - rt[i]) / 1000;
          if (age < 0 || age >= RIPPLE_LIFE) continue;
          const left = 1 - age / RIPPLE_LIFE;
          ox[m] = rx[i];
          oy[m] = ry[i];
          rad[m] = RIPPLE_SPEED * age;
          amp[m] = rs[i] * left * left;
          m++;
        }
      }
      for (let k = 0; k < n; k++) {
        let lift = 0; // px up (negative: down)
        let swing = 0; // -1 to 1 and a little over: the trough to the crest
        if (live) {
          lift = WAVE_1.lift * Math.sin(p1[k] - t1) + WAVE_2.lift * Math.sin(p2[k] - t2);
          swing = lift / LIFT_MAX;
          for (let i = 0; i < m; i++) {
            const dx = x[k] - ox[i];
            const dy = y[k] - oy[i];
            const d = Math.sqrt(dx * dx + dy * dy);
            const u = (d - rad[i]) / RIPPLE_RING;
            if (u > 3 || u < -3) continue;
            const g = (Math.exp(-u * u) * Math.cos(1.8 * u) * amp[i]) / (1 + d / 260);
            lift += RIPPLE_LIFT * g;
            swing += 0.8 * g;
          }
        }
        const s = size * (1 + 0.08 * swing);
        ctx.globalAlpha = Math.min(1, Math.max(0, REST * (1 + SWING * swing))) * fade[k];
        ctx.drawImage(sprite, x[k] * dpr - s / 2, (y[k] - lift) * dpr - s / 2, s, s);
      }
      ctx.globalAlpha = 1;
    };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const gap = t - lastFrame;
      // The cap: a little under the interval, so a display that is not an even multiple still gets close.
      if (gap < (phone.matches ? FRAME_MS_PHONE : FRAME_MS) - 3) return;
      lastFrame = t;
      clock += Math.min(100, gap);
      draw();
    };

    const start = () => {
      if (raf || calm.matches || !onScreen || document.hidden) return;
      lastFrame = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const layout = () => {
      const nextDpr = Math.min(2, window.devicePixelRatio || 1);
      const nextCell = phone.matches ? CELL_PHONE : CELL;
      if (canvas.clientWidth !== w || canvas.clientHeight !== h || nextDpr !== dpr || nextCell !== cell || !sprite) {
        w = canvas.clientWidth;
        h = canvas.clientHeight;
        dpr = nextDpr;
        cell = nextCell;
        canvas.width = Math.max(1, Math.round(w * dpr));
        canvas.height = Math.max(1, Math.round(h * dpr));
        dots = layOut(w, h, cell);
        sprite = makeSprite(dpr, root.classList.contains("dark") ? DARK : LIGHT);
      }
      draw();
      canvas.toggleAttribute("data-ready", true);
    };
    const recolour = () => {
      sprite = makeSprite(dpr, root.classList.contains("dark") ? DARK : LIGHT);
      draw();
    };

    // A ripple where the pointer is: at once for a press or touch, then at most one per RIPPLE_EVERY_MS and RIPPLE_EVERY_PX of travel.
    const onPoint = (e: PointerEvent) => {
      if (calm.matches || !raf) return;
      const press = e.type === "pointerdown";
      if (!press && (e.timeStamp - lastSpawn < RIPPLE_EVERY_MS || Math.hypot(e.clientX - lastX, e.clientY - lastY) < RIPPLE_EVERY_PX)) return;
      lastSpawn = e.timeStamp;
      lastX = e.clientX;
      lastY = e.clientY;
      const box = canvas.getBoundingClientRect();
      rx[nextRipple] = e.clientX - box.left;
      ry[nextRipple] = e.clientY - box.top;
      rs[nextRipple] = press ? 1 : 0.7;
      rt[nextRipple] = clock;
      nextRipple = (nextRipple + 1) % RIPPLES;
    };
    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };
    const onCalm = () => {
      if (calm.matches) {
        stop();
        draw();
      } else start();
    };

    layout();
    const resize = new ResizeObserver(layout);
    resize.observe(canvas);
    const theme = new MutationObserver(recolour);
    theme.observe(root, { attributes: true, attributeFilter: ["class"] });
    const visible =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((entries) => {
            onScreen = entries[entries.length - 1].isIntersecting;
            if (onScreen) start();
            else stop();
          });
    visible?.observe(canvas);

    area.addEventListener("pointermove", onPoint, { passive: true });
    area.addEventListener("pointerdown", onPoint, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    calm.addEventListener("change", onCalm);
    phone.addEventListener("change", layout);
    start();

    return () => {
      stop();
      resize.disconnect();
      theme.disconnect();
      visible?.disconnect();
      area.removeEventListener("pointermove", onPoint);
      area.removeEventListener("pointerdown", onPoint);
      document.removeEventListener("visibilitychange", onVisibility);
      calm.removeEventListener("change", onCalm);
      phone.removeEventListener("change", layout);
    };
  }, []);

  return <canvas ref={ref} className="lp-hero-dots" aria-hidden="true" />;
}
