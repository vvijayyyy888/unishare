// The hero's story in three chapters (Browse, Save, Generate), drawn on one canvas in
// canvas units (hero.css), so the same scene scales to any width. Plain markup, no
// hooks: the server draws its still frames with a frozen timeline (timeline-core.ts),
// and StoryLive.tsx plays it in the browser with the shared timeline and the pointer.
// Text and sample content come in as props (from lib/landing.ts), so the page's text
// isn't bundled with this code.

import { Fragment } from "react";
import type { HeroStory } from "@/lib/landing";
import { abs, u } from "../scenes/geometry";
import { CheckMark, Glyph, GLYPH, Ring, Swap } from "../scenes/parts";
import type { Waypoint } from "../scenes/Pointer";
import { frozen, timeline, type Timeline } from "../scenes/timeline-core";

type Content = HeroStory["content"];
type Style = React.CSSProperties;

/** The canvas in canvas units (16:10). */
const CW = 42;
const CH = 26.25;
/** A point on the canvas (units from its top left), as % of it, for the pointer. */
const pt = (x: number, y: number): [number, number] => [(x / CW) * 100, (y / CH) * 100];

/** Where things are, in canvas units. */
const SIDE = 7.8;
const CARD = { w: 15.4, h: 7.6, at: [[9, 9.1], [25.4, 9.1], [9, 17.4], [25.4, 17.4]] as const };
const FILTER_W = [9.4, 6.8, 8];
/** The material page: left of it is the sidebar; its parts are placed in canvas units too. */
const PANEL = { x: 21.9, y: 5.2, w: 18.9, h: 19.9 };
/** The scrolling body of the tool panel (its window), and where it scrolls to. */
const BODY = { x: 0.8, y: 3.6, w: 17.3, h: 15.5, quiz: -4.4, map: -16 };
const MAP = { cx: 8.65, cy: 28.3, nodes: [[3.3, 23.9], [14, 23.9], [3.3, 32.7], [14, 32.7]] as const };

const NAV_ICON = [
  "M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z",
  GLYPH.bookmark,
  GLYPH.upload,
  "M7 7.5h11.5m0 0L15 4m3.5 3.5L15 11M17 16.5H5.5m0 0L9 13m-3.5 3.5L9 20",
];
const SPARK = "M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4M6 6l2.8 2.8M15.2 15.2 18 18M6 18l2.8-2.8M15.2 8.8 18 6";

/** A box placed in canvas units, relative to the material page (which starts after the sidebar). */
const pg = (x: number, y: number, w?: number, h?: number) => abs(x - SIDE, y, w, h);

export interface ChapterProps {
  t: Timeline;
  story: HeroStory;
  /** Drawn over everything (the pointer, in the browser). */
  overlay?: React.ReactNode;
  /** Fade in: the story starting over. */
  fadeIn?: boolean;
  /** Fade out at the end to start over (not when the story plays just once). */
  loop?: boolean;
}

/** The app around a chapter: sidebar (with the Library count), step label, sample notice. */
function Canvas({ story, n, count, style, overlay, children }: { story: HeroStory; n: number; count: React.ReactNode; style?: Style; overlay?: React.ReactNode; children: React.ReactNode }) {
  const c = story.content;
  return (
    <div className="hs-canvas" style={style}>
      <aside className="hs-side">
        <span className="hs-logo">UniShare</span>
        {c.nav.map((label, i) => (
          <span key={label} className="hs-nav" {...(i === 0 ? { "data-active": "" } : {})}>
            <Glyph d={NAV_ICON[i]} />
            {label}
            {i === 1 && count}
          </span>
        ))}
      </aside>
      {children}
      <span className="hs-step">
        <b>{n + 1}</b>
        {story.chapters[n].name}
      </span>
      <span className="hs-sample">{story.sample}</span>
      {overlay}
    </div>
  );
}

// ---- Chapter 1: Browse ----

function ResultCard({ x, y, item, style, children, name }: { x: number; y: number; item: { title: string; meta: string }; style?: Style; children?: React.ReactNode; name?: string }) {
  return (
    <div className="sc-card" style={{ ...abs(x, y, CARD.w, CARD.h), ...style }} {...(name ? { "data-t": name } : {})}>
      {children}
      <div className="relative flex h-full flex-col p-[0.85em]">
        <Glyph d={GLYPH.file} className="sc-muted" />
        <p className="mt-[0.45em] text-[1.02em] font-semibold leading-[1.25]">{item.title}</p>
        <p className="sc-muted mt-auto text-[0.76em]">{item.meta}</p>
      </div>
    </div>
  );
}

/** Browse: search, suggestions, filters and results. Also drawn still: as the first frame, and under chapter 2. */
function BrowseView({ t, c }: { t: Timeline; c: Content }) {
  return (
    <>
      <div className="sc-input" style={{ ...abs(9, 1.2, 31.8, 2.6), fontSize: u(1) }} data-t="search">
        <Glyph d={GLYPH.search} className="sc-muted" />
        <span className="relative block h-[1.3em] min-w-0 flex-1">
          {t.shows(0, 0.17) && (
            <span className="absolute inset-y-0 left-0 truncate text-[var(--placeholder)]" style={t.play(["sc-out", 0.14, 150])}>
              {c.placeholder}
            </span>
          )}
          {t.shows(0.15) && (
            <span className="hs-type" style={t.play(["sc-in", 0.15, 1])}>
              {c.query}
              <span className="sc-cover" style={{ ...t.play(["sc-uncover", 0.15, 900, "steps(14, end)"]), ["--sc-cover" as string]: "var(--field)" }} />
            </span>
          )}
        </span>
        {t.shows(0.13, 0.52) && <Ring t={t} at={0.13} until={0.5} />}
      </div>

      <div className="absolute flex gap-[0.5em]" style={{ left: u(9), top: u(4.35) }}>
        {c.filters.map((f, i) => {
          const on = 0.52 + i * 0.045;
          return (
            <span key={f.off} className="inline-grid" style={{ width: u(FILTER_W[i]), fontSize: u(0.8) }}>
              <span className="sc-pill justify-between [grid-area:1/1]" style={{ fontSize: "1em" }}>
                {f.off}
                <Glyph d={GLYPH.chevron} className="sc-muted" />
              </span>
              {t.shows(on) && (
                <span className="sc-pill justify-between [grid-area:1/1]" data-on="" style={{ fontSize: "1em", ...t.play(["sc-pop", on, 300]) }}>
                  {f.on}
                  <CheckMark />
                </span>
              )}
            </span>
          );
        })}
      </div>

      <p className="absolute font-semibold" style={{ left: u(9), top: u(7.15) }}>
        {c.heading}
      </p>
      <span className="sc-muted absolute" style={{ right: u(1.2), top: u(7.3), fontSize: u(0.8) }}>
        <Swap t={t} at={0.56} from={c.counts[0]} to={c.counts[1]} />
      </span>

      {CARD.at.map(([x, y], i) => (
        <Fragment key={i}>
          {t.shows(0, 0.6) && <ResultCard x={x} y={y} item={c.before[i]} style={t.play(["sc-out", 0.53 + i * 0.012, 250])} />}
          {t.shows(0.56) && (
            <ResultCard
              x={x}
              y={y}
              item={c.after[i]}
              name={`card-${i}`}
              style={i === 0 ? t.play(["sc-up", 0.58, 420], ["hs-lift", 0.82, 350]) : t.play(["sc-up", 0.58 + i * 0.035, 420])}
            >
              {i === 0 && t.shows(0.82) && (
                <>
                  <span className="hs-lift-shadow" style={t.play(["sc-in", 0.82, 350])} />
                  <span className="sc-pill absolute" style={{ right: u(0.75), top: u(0.75), fontSize: u(0.72), ...t.play(["sc-pop", 0.84, 300]) }}>
                    {c.type}
                  </span>
                </>
              )}
            </ResultCard>
          )}
        </Fragment>
      ))}

      {t.shows(0.32, 0.56) && (
        <div className="sc-card hs-shadow z-20 pb-[0.5em]" style={{ ...abs(9, 4.1, 26), ...t.play(["sc-down", 0.33, 300], ["sc-out", 0.52, 200]) }}>
          {c.suggestions.map((s, i) => (
            <div key={s.group} className="px-[0.75em] pt-[0.5em]">
              <p className="hs-label px-[0.5em]">{s.group}</p>
              <div className="relative mt-[0.2em] flex items-baseline gap-[0.6em] rounded-[0.6em] px-[0.5em] py-[0.4em]" {...(i === c.pick ? { "data-t": "sugg" } : {})}>
                {i === c.pick && <span className="absolute inset-0 rounded-[inherit] bg-[var(--subtle)]" style={t.play(["sc-in", 0.47, 150])} />}
                <span className="relative truncate text-[0.95em] font-medium">{s.label}</span>
                <span className="sc-muted relative ml-auto shrink-0 text-[0.75em]">{s.detail}</span>
                {i === c.pick && <Ring t={t} at={0.47} />}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function BrowseChapter({ t, story, overlay, fadeIn }: ChapterProps) {
  const c = story.content;
  return (
    <Canvas story={story} n={0} count={<span className="hs-count">{c.libraryCount}</span>} style={fadeIn ? t.play(["sc-in", 0, 400]) : undefined} overlay={overlay}>
      <BrowseView t={t} c={c} />
    </Canvas>
  );
}

// ---- The material page (chapters 2 and 3) ----

function MaterialPage({ t, c, opening, saving, tabs, body }: { t: Timeline; c: Content; opening?: boolean; saving?: boolean; tabs?: boolean; body: React.ReactNode }) {
  const saved = (
    <span className="inline-flex items-center gap-[0.45em]">
      <CheckMark />
      {c.saved}
    </span>
  );
  return (
    <div
      className="absolute bg-[var(--background)]"
      style={{ ...abs(SIDE, 0, CW - SIDE, CH), ...(opening ? { ...t.play(["hs-open", 0.1, 450]), transformOrigin: `${u(8.9)} ${u(13.1)}` } : {}) }}
    >
      <p className="absolute truncate font-semibold" style={{ ...pg(9, 1.15, 21.5), fontSize: u(1.25) }}>
        {c.material.title}
      </p>
      <p className="sc-muted absolute truncate" style={{ ...pg(9, 3), fontSize: u(0.78) }}>
        {c.material.meta}
      </p>
      <span className="sc-btn sc-btn-2 absolute" style={{ ...pg(31.4, 1.25, 9.4, 2.5), fontSize: u(0.85) }} data-t="save">
        {saving ? (
          <Swap
            t={t}
            at={0.68}
            from={
              <span className="inline-flex items-center gap-[0.45em]">
                <Glyph d={GLYPH.bookmark} />
                {c.save}
              </span>
            }
            to={saved}
          />
        ) : (
          saved
        )}
        {saving && t.shows(0.38, 0.66) && <Ring t={t} at={0.38} until={0.64} />}
      </span>

      {/* The document */}
      <div className="sc-card absolute overflow-hidden" style={pg(9, 5.2, 11.8, 19.9)}>
        <p className="sc-muted flex items-center gap-[0.4em] border-b border-[var(--border)] px-[0.8em] py-[0.5em] text-[0.62em]">
          <Glyph d={GLYPH.file} />
          <span className="truncate">{c.material.file}</span>
        </p>
        <div className="p-[0.85em]">
          <p className="text-[0.8em] font-semibold">{c.material.title}</p>
          <svg viewBox="0 0 120 70" className="mt-[0.6em] w-full" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M8 6v58h106" className="text-[var(--border)]" />
            <path d="M14 12C40 22 70 44 108 58" />
            <path d="M14 58C40 48 70 26 108 12" strokeDasharray="4 4" />
            <circle cx="61" cy="35" r="3.5" fill="currentColor" stroke="none" />
          </svg>
          <div className="mt-[0.8em] space-y-[0.55em]">
            {[100, 88, 95, 72, 90, 64].map((w) => (
              <i key={w} className="sc-bar" style={{ width: `${w}%`, height: u(0.45) }} />
            ))}
          </div>
        </div>
      </div>

      {/* The tools */}
      <div className="sc-card absolute" style={pg(PANEL.x, PANEL.y, PANEL.w, PANEL.h)}>
        <div className="absolute rounded-full bg-[var(--subtle)]" style={abs(0.8, 0.8, 17.3, 2.3)}>
          <span className="absolute" style={{ ...abs(0.25, 0.25, 5.6, 1.8), ...(tabs ? { ...t.play(["sc-move", 0.473, 350]), ["--dx" as string]: "100%" } : {}) }}>
            <span className="block h-full" style={tabs ? { ...t.play(["sc-move", 0.7, 350]), ["--dx" as string]: "100%" } : undefined}>
              <i className="block h-full rounded-full border border-[var(--border)] bg-[var(--card)]" />
            </span>
          </span>
          <div className="absolute inset-[0.25em] grid grid-cols-3">
            {c.tabs.map((tab, i) => (
              <span key={tab} className="relative grid place-items-center text-[0.82em] font-medium" data-t={`tab-${i}`}>
                {tab}
              </span>
            ))}
          </div>
        </div>
        <div className="absolute overflow-hidden" style={abs(BODY.x, BODY.y, BODY.w, BODY.h)}>
          {body}
        </div>
      </div>
    </div>
  );
}

/** The Summary tab before anything is generated. */
function Prompt({ t, c, style, pressAt }: { t: Timeline; c: Content; style?: Style; pressAt?: number }) {
  return (
    <div className="absolute inset-x-0 top-0 flex flex-col items-center px-[1em] pt-[2em] text-center" style={style}>
      <span className="grid h-[2.6em] w-[2.6em] place-items-center rounded-full bg-[var(--subtle)]">
        <Glyph d={SPARK} />
      </span>
      <p className="mt-[0.7em] font-semibold">{c.tabs[0]}</p>
      <p className="sc-muted mt-[0.25em] text-[0.78em]">{c.summaryHint}</p>
      <span className="sc-btn relative mt-[1.1em] text-[0.85em]" data-t="generate" style={pressAt ? t.play(["sc-press", pressAt, 250]) : undefined}>
        <Glyph d={SPARK} />
        {c.generate}
        {pressAt && t.shows(pressAt, pressAt + 0.06) && <Ring t={t} at={pressAt} until={pressAt + 0.04} />}
      </span>
    </div>
  );
}

// ---- Chapter 2: Save ----

function SaveChapter({ t, story, overlay }: ChapterProps) {
  const c = story.content;
  const browseEnd = frozen(timeline(story.chapters[0].ms, [0]), 1);
  return (
    <Canvas
      story={story}
      n={1}
      count={
        <span className="hs-count" style={t.play(["sc-bounce", 0.72, 450])}>
          <Swap t={t} at={0.72} from={c.libraryCount} to={c.libraryCount + 1} />
        </span>
      }
      overlay={overlay}
    >
      {t.shows(0, 0.3) && (
        <div style={t.play(["sc-out", 0.22, 200])}>
          <BrowseView t={browseEnd} c={c} />
          <span className="absolute rounded-[0.9em]" style={{ ...abs(9, 8.7, CARD.w, CARD.h) }}>
            <Ring t={t} at={0.07} until={0.2} />
          </span>
        </div>
      )}
      <MaterialPage t={t} c={c} opening saving body={<Prompt t={t} c={c} />} />

      {t.shows(0.4, 0.7) && (
        <div className="sc-card hs-shadow absolute z-20 px-[0.5em] pb-[0.5em] pt-[0.7em]" style={{ ...abs(29.6, 4.1, 11.2), ...t.play(["sc-down", 0.42, 280], ["sc-out", 0.66, 200]) }}>
          <p className="px-[0.5em] text-[0.82em] font-semibold">{c.save}</p>
          {c.folders.map((f, i) => (
            <div key={f} className="relative mt-[0.25em] flex items-center gap-[0.5em] rounded-[0.6em] px-[0.5em] py-[0.35em] text-[0.82em]" {...(i === c.folder ? { "data-t": "folder" } : {})}>
              {i === c.folder && <span className="absolute inset-0 rounded-[inherit] bg-[var(--subtle)]" style={t.play(["sc-in", 0.6, 150])} />}
              <span className="relative grid h-[1.05em] w-[1.05em] place-items-center rounded-full border border-[var(--field-border)]">
                {i === c.folder && <i className="block h-[0.5em] w-[0.5em] rounded-full bg-[var(--foreground)]" style={t.play(["sc-pop", 0.6, 220])} />}
              </span>
              <span className="relative truncate">{f}</span>
              {i === c.folder && <Ring t={t} at={0.6} />}
            </div>
          ))}
        </div>
      )}

      {t.shows(0.66) && (
        <div className="sc-card hs-shadow absolute z-20 flex items-center gap-[0.6em] px-[0.9em]" style={{ ...abs(16.4, 22.4, 17, 2.6), ...t.play(["sc-up", 0.68, 350]) }}>
          <span className="hs-ok">
            <CheckMark />
          </span>
          <span className="text-[0.88em] font-semibold">{c.toast}</span>
          <span className="sc-muted truncate text-[0.78em]">{c.folders[c.folder]}</span>
        </div>
      )}
    </Canvas>
  );
}

// ---- Chapter 3: Generate ----

function GenerateBody({ t, c }: { t: Timeline; c: Content }) {
  return (
    <div className="absolute inset-x-0 top-0" style={{ ...t.play(["sc-move", 0.477, 450]), ["--dy" as string]: u(BODY.quiz) }}>
      <div className="relative" style={{ ...t.play(["sc-move", 0.703, 450]), ["--dy" as string]: u(BODY.map), height: u(36) }}>
        {t.shows(0, 0.14) && <Prompt t={t} c={c} pressAt={0.113} style={t.play(["sc-out", 0.127, 150])} />}

        {/* Generating: placeholder lines with a sheen */}
        {t.shows(0.12, 0.26) && (
          <div className="absolute inset-x-0 top-0" style={{ ...t.play(["sc-in", 0.127, 150], ["sc-out", 0.247, 150]), height: u(8) }}>
            <i className="hs-skel" style={{ ...abs(0, 0.5, 6), height: u(0.9) }} />
            {[100, 94, 98, 66].map((w, i) => (
              <i key={w} className="hs-skel" style={{ left: 0, top: u(2.3 + i * 1.4), width: `${w}%`, height: u(0.7) }} />
            ))}
            <span className="hs-sheen">
              <i style={t.play(["hs-sheen", 0.13, 900, "linear"])} />
            </span>
          </div>
        )}

        {/* The summary, typed line by line; the key sentence highlighted */}
        {t.shows(0.24) && (
          <div style={t.play(["sc-in", 0.247, 200])}>
            <p className="absolute font-semibold" style={{ ...abs(0, 0.3), fontSize: u(0.95) }}>
              {c.tabs[0]}
            </p>
            {c.summary.map((line, i) => {
              const at = 0.253 + i * 0.037;
              return (
                <p key={line} className="absolute" style={{ ...abs(0, 1.9 + i * 1.4), fontSize: u(0.95) }}>
                  <span className="hs-type">
                    {i >= c.key && t.shows(0.41) && <span className="hs-mark" style={t.play(["sc-grow-x", 0.413 + (i - c.key) * 0.027, 260])} />}
                    {line}
                    {t.shows(0, at + 0.045) && <span className="sc-cover" style={{ ...t.play(["sc-uncover", at, 280, "steps(24, end)"]), ["--sc-cover" as string]: "var(--card)" }} />}
                  </span>
                </p>
              );
            })}
          </div>
        )}

        {/* A quiz question, answered; the score fills */}
        {t.shows(0.46) && (
          <div style={t.play(["sc-in", 0.48, 300])}>
            <p className="absolute font-semibold" style={{ ...abs(0, 8.4), fontSize: u(0.95) }}>
              {c.tabs[1]}
            </p>
            <p className="sc-muted absolute" style={{ ...abs(0, 9.75), fontSize: u(0.72) }}>
              {c.progress}
            </p>
            <span className="hs-ring absolute" style={abs(14.3, 8.25)}>
              <i>
                <b style={{ ...t.play(["hs-turn", 0.6, 250, "linear"]), ["--r" as string]: "180deg" }} />
              </i>
              <i>
                <b style={{ ...t.play(["hs-turn", 0.633, 250, "linear"]), ["--r" as string]: "180deg" }} />
              </i>
              <span style={t.play(["sc-pop", 0.64, 250])}>{c.score}</span>
            </span>
            <p className="absolute font-medium leading-[1.3]" style={{ ...abs(0, 11.45, 16.8), fontSize: u(0.9) }}>
              {c.question}
            </p>
            {c.options.map((option, i) => {
              const answer = i === c.answer;
              return (
                <div
                  key={option}
                  className="sc-card absolute flex items-center gap-[0.55em] px-[0.55em]"
                  style={{ ...abs(0, 14.2 + i * 1.95, BODY.w, 1.7), ...t.play(["sc-up", 0.49 + i * 0.015, 300]) }}
                >
                  {answer && <span className="absolute inset-0 rounded-[inherit] bg-[var(--subtle)]" style={t.play(["sc-in", 0.573, 200])} />}
                  <span className="relative grid h-[1.25em] w-[1.25em] place-items-center rounded-full border border-[var(--border)] text-[0.68em] font-semibold">
                    {String.fromCharCode(65 + i)}
                  </span>
                  <span className="relative flex-1 text-[0.88em]">{option}</span>
                  {answer && (
                    <>
                      <span className="hs-ok relative" style={t.play(["sc-pop", 0.593, 300])}>
                        <CheckMark />
                      </span>
                      <Ring t={t} at={0.573} />
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* A glimpse of the mind map: branches grow from the centre */}
        {t.shows(0.7) &&
          MAP.nodes.map(([x, y], i) => {
            const dx = x - MAP.cx;
            const dy = y - MAP.cy;
            return (
              <Fragment key={i}>
                <span className="hs-arm" style={{ left: u(MAP.cx), top: u(MAP.cy), width: u(Math.hypot(dx, dy)), ["--a" as string]: `${(Math.atan2(dy, dx) * 180) / Math.PI}deg` }}>
                  <i style={t.play(["sc-grow-x", 0.745 + i * 0.012, 300])} />
                </span>
                <span className="hs-at" style={{ left: u(x), top: u(y) }}>
                  <span className="hs-node" style={t.play(["sc-pop", 0.762 + i * 0.012, 280])}>
                    {c.map.branches[i]}
                  </span>
                </span>
              </Fragment>
            );
          })}
        {t.shows(0.7) && (
          <span className="hs-at" style={{ left: u(MAP.cx), top: u(MAP.cy) }}>
            <span className="hs-node" data-center="" style={t.play(["sc-pop", 0.733, 300])}>
              {c.map.center}
            </span>
          </span>
        )}
      </div>
    </div>
  );
}

function GenerateChapter({ t, story, overlay, loop = true }: ChapterProps) {
  const c = story.content;
  return (
    <Canvas story={story} n={2} count={<span className="hs-count">{c.libraryCount + 1}</span>} style={loop ? t.play(["sc-out", 0.933, 500]) : undefined} overlay={overlay}>
      <MaterialPage t={t} c={c} tabs body={<GenerateBody t={t} c={c} />} />
    </Canvas>
  );
}

export interface ChapterSpec {
  Component: (props: ChapterProps) => React.JSX.Element;
  /** Where the pointer goes (moments are fractions of the chapter). */
  path: Waypoint[];
}

/** The three chapters, in order. Their lengths are in lib/landing.ts (hero.story.chapters). */
export const CHAPTERS: ChapterSpec[] = [
  {
    Component: BrowseChapter,
    path: [[0.05, pt(37.5, 23)], [0.13, "search@0.1,0.5", true], [0.36, pt(22, 7.4)], [0.47, "sugg@0.35,0.5", true], [0.64, pt(30, 15.5)], [0.8, "card-0@0.62,0.45"]],
  },
  {
    Component: SaveChapter,
    path: [[0, "card-0@0.62,0.45"], [0.07, "card-0@0.62,0.45", true], [0.38, "save@0.45,0.5", true], [0.6, "folder@0.4,0.5", true], [0.82, pt(33, 17.5)]],
  },
  {
    Component: GenerateChapter,
    path: [
      [0, pt(33, 17.5)],
      [0.05, "tab-0", true],
      [0.113, "generate", true],
      [0.2, pt(36, 16.5)],
      [0.473, "tab-1", true],
      [0.573, pt(27.5, 21.4), true],
      [0.66, pt(34, 14)],
      [0.7, "tab-2", true],
      [0.8, pt(37.5, 20.5)],
    ],
  },
];

/** The timeline of a chapter (its length comes from the text). */
export const chapterTimeline = (story: HeroStory, n: number) => timeline(story.chapters[n].ms, [0]);
