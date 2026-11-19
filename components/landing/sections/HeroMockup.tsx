import { Fragment } from "react";
import { landing } from "@/lib/landing";
import AppFrame from "../AppFrame";
import Icon from "../Icon";

// The mind map is drawn on a 220 × 130 grid (scaled to fit, like an SVG viewBox).
const MAP_W = 220;
const MAP_H = 130;
const MAP_CENTER = [110, 65] as const;
const MAP_BRANCHES = [
  [38, 26],
  [182, 26],
  [38, 104],
  [182, 104],
] as const;
/** Where a point of the grid is, as a position inside the map. */
const mapPoint = (x: number, y: number) => ({ left: `${(x / MAP_W) * 100}%`, top: `${(y / MAP_H) * 100}%` });

/**
 * The hero's product mockup (sample content): a PDF page, and a tool panel that
 * loops through a summary typing in, a quiz answer being picked and a mind map
 * drawing itself. CSS only (see landing.css); with reduced motion it shows
 * the finished summary. Decorative: the text next to it says the same.
 */
export default function HeroMockup() {
  const m = landing.hero.mockup;
  return (
    <div className="lp-hero-mockup" data-motion-root="" role="img" aria-label={m.label}>
      <AppFrame address={`unishare / ${m.pageTitle.toLowerCase()}`}>
        <div className="grid aspect-[4/3.2] grid-cols-1 gap-3 p-3 sm:aspect-[16/11] sm:grid-cols-[0.95fr_1.15fr] sm:p-4" aria-hidden="true">
          {/* The material: a PDF page */}
          <div className={`lp-hero-page relative hidden flex-col rounded-xl border border-border bg-background p-3 sm:flex`}>
            <div className="flex items-center gap-1.5 pr-14 text-[10px] font-medium text-muted">
              <Icon name="file" className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{m.file}</span>
            </div>
            <p className="mt-2 text-[11px] font-semibold leading-tight">{m.pageTitle}</p>
            <p className="text-[9px] text-muted">{m.course}</p>
            <svg viewBox="0 0 120 70" className="mt-2 w-full text-foreground" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
              <path d="M8 6v58h106" className="text-muted" stroke="currentColor" opacity="0.5" />
              <path d="M14 12C40 22 70 44 108 58" />
              <path d="M14 58C40 48 70 26 108 12" strokeDasharray="3 3" />
              <circle cx="61" cy="35" r="3" fill="currentColor" stroke="none" />
            </svg>
            <div className="mt-2 space-y-1.5">
              {[92, 80, 86, 60].map((w) => (
                <i key={w} className="block h-1.5 rounded-full bg-subtle" style={{ width: `${w}%` }} />
              ))}
            </div>
            <span className="absolute right-2 top-2 rounded-full border border-border bg-card px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-muted">
              {m.sample}
            </span>
          </div>

          {/* The tools */}
          <div className="relative flex min-h-0 flex-col rounded-xl border border-border bg-background">
            <div className="relative m-1.5 flex gap-1 rounded-full bg-subtle p-1">
              <i className={`lp-hero-tab-pill absolute inset-y-1 left-1 w-[calc((100%-1rem)/3)] rounded-full border border-border bg-card`} />
              {m.tabs.map((tab) => (
                <span key={tab} className="relative flex-1 whitespace-nowrap rounded-full px-1 py-1 text-center text-[10px] font-medium">
                  {tab}
                </span>
              ))}
            </div>

            <div className="relative min-h-0 flex-1 overflow-hidden">
              {/* Summary */}
              <div className={`lp-hero-panel lp-hero-summary absolute inset-0 p-3`}>
                <p className="text-[11px] font-semibold">{m.tabs[0]}</p>
                <ul className="mt-2 space-y-2">
                  {m.summary.map((line, i) => (
                    <li key={line} className="flex gap-1.5 text-[10px] leading-snug">
                      <span className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-foreground" />
                      <span className={`lp-hero-type relative`} style={{ "--line": i } as React.CSSProperties}>
                        {i === 1 ? <mark className="rounded bg-subtle px-0.5 text-foreground">{line}</mark> : line}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Quiz */}
              <div className={`lp-hero-panel lp-hero-quiz absolute inset-0 p-3`}>
                <p className="text-[10px] font-semibold leading-snug">{m.question}</p>
                <ul className="mt-2 space-y-1.5">
                  {m.options.map((option, i) => (
                    <li
                      key={option}
                      className={`relative flex items-center justify-between rounded-lg border border-border px-2 py-1.5 text-[10px] ${i === m.answer ? "lp-hero-answer" : ""}`}
                    >
                      <span className="relative z-10">{option}</span>
                      {i === m.answer && (
                        <>
                          <span className="lp-hero-check relative z-10 grid h-4 w-4 place-items-center rounded-full bg-primary text-on-primary">
                            <Icon name="check" className="h-2.5 w-2.5" />
                          </span>
                          {/* The pointer lands here: inside the answer, so it hits it at any size. */}
                          <i className="lp-hero-cursor absolute left-[38%] top-[45%] z-20">
                            <i className="lp-hero-cursor-y block">
                              <svg viewBox="0 0 16 20" className="h-4 w-4" aria-hidden="true">
                                <path d="M2 1.5v15l4-3.6 2.6 5.6 2.3-1-2.6-5.4H14z" fill="var(--foreground)" stroke="var(--background)" strokeWidth="1.2" strokeLinejoin="round" />
                              </svg>
                              <i className="lp-hero-ripple absolute -left-2 -top-2 h-5 w-5 rounded-full border-2 border-foreground" />
                            </i>
                          </i>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Mind map: HTML rather than SVG, so its motion runs off the main thread
                  (browsers can't hand animated SVG parts to the compositor). */}
              <div className={`lp-hero-panel lp-hero-map absolute inset-0 grid place-items-center`}>
                <div className="lp-map">
                  {MAP_BRANCHES.map(([x, y], i) => (
                    <Fragment key={i}>
                      {/* A line from the centre out to the branch (grows outwards). */}
                      <i
                        className="lp-map-arm"
                        style={
                          {
                            "--a": `${(Math.atan2(y - MAP_CENTER[1], x - MAP_CENTER[0]) * 180) / Math.PI}deg`,
                            "--len": Math.hypot(x - MAP_CENTER[0], y - MAP_CENTER[1]),
                          } as React.CSSProperties
                        }
                      >
                        <i className="lp-hero-branch" style={{ "--b": i } as React.CSSProperties} />
                      </i>
                      <span className="lp-hero-node lp-map-node" style={{ "--b": i, ...mapPoint(x, y) } as React.CSSProperties}>
                        {m.map.branches[i]}
                      </span>
                    </Fragment>
                  ))}
                  <span className="lp-hero-center lp-map-center" style={mapPoint(...MAP_CENTER)}>
                    {m.map.center}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </AppFrame>
    </div>
  );
}
