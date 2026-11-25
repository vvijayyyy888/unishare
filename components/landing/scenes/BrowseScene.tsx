import { landing, tourSamples as S } from "@/lib/landing";
import { abs, pc, pm } from "./geometry";
import { GLYPH, Glyph, Ring, Swap, Typed } from "./parts";
import Pointer from "./Pointer";
import SceneChrome from "./SceneChrome";
import type { SceneProps } from "./timeline";

export const browseSpec = { duration: 7600, steps: [0, 0.3, 0.6] };

const CARDS: [number, number][] = [
  [1.3, 6.2],
  [20.2, 6.2],
  [1.3, 16.2],
  [20.2, 16.2],
];

/** Search, pick a suggestion, switch a filter on: the results narrow and reorder. */
export default function BrowseScene({ t, labels }: SceneProps) {
  const b = S.browse;
  return (
    <SceneChrome
      t={t}
      address={landing.motion.scenes.browse.address}
      active="browse"
      labels={labels}
      top={
        <div className="sc-input" style={{ width: "21em" }} data-t="search">
          <Glyph d={GLYPH.search} className="sc-muted" />
          <span className="grid min-w-0 flex-1">
            <span className="sc-muted truncate [grid-area:1/1]" style={t.play(["sc-out", 0.13, 150], ["sc-in", 0.48, 250])}>
              {b.placeholder}
            </span>
            <span className="[grid-area:1/1]" style={t.play(["sc-in", 0.13, 1], ["sc-out", 0.47, 200])}>
              <Typed t={t} at={0.14} ms={650} cover="var(--field)">
                {b.query}
              </Typed>
            </span>
          </span>
        </div>
      }
      overlay={
        <Pointer
          t={t}
          path={[
            [0.02, pm(26, 21)],
            [0.11, "search@0.35,0.5", true],
            [0.3, pc(17, 2.6)],
            [0.44, "suggestion@0.4,0.5", true],
            [0.54, "chip-term", true],
            [0.7, pm(31, 13)],
            [0.84, "card-0@0.45,0.45", true],
          ]}
        />
      }
    >
      {/* Filter chips: the university is on; the course and the term switch on. */}
      <div className="flex gap-[0.5em]" style={abs(1.3, 1.3)}>
        <span className="sc-pill" data-on="">
          {S.university}
        </span>
        <span className="inline-grid">
          <span className="sc-pill [grid-area:1/1]">{S.courseCode}</span>
          <span className="sc-pill [grid-area:1/1]" data-on="" style={t.play(["sc-in", 0.48, 250])}>
            {S.courseCode}
          </span>
        </span>
        <span className="inline-grid" data-t="chip-term">
          <span className="sc-pill [grid-area:1/1]">{S.term}</span>
          <span className="sc-pill [grid-area:1/1]" data-on="" style={t.play(["sc-in", 0.55, 250])}>
            {S.term}
          </span>
        </span>
      </div>

      <p className="sc-h" style={abs(1.3, 3.9)}>
        {b.heading}
      </p>
      <span className="sc-sm sc-muted text-right" style={abs(28.4, 4.15, 10)}>
        <Swap t={t} at={0.6} from={b.results[0]} to={b.results[1]} />
      </span>

      {b.cards.map((card, i) => {
        const [x, y] = CARDS[i];
        const style =
          i === 1 ? t.play(["sc-out", 0.58, 300]) : i === 3 ? { ["--dy" as string]: "-10em", ...t.play(["sc-move", 0.62, 700]) } : undefined;
        return (
          <article key={card.title} className="sc-card p-[0.9em]" style={{ ...abs(x, y, 18.2, 9.2), ...style }} data-t={`card-${i}`}>
            <span className="sc-pill">{card.type}</span>
            <p className="sc-sm mt-[0.6em] font-semibold">{card.title}</p>
            <p className="sc-xs sc-muted mt-[0.2em]">
              {card.course} · {S.university}
            </p>
            <div className="mt-[0.8em] space-y-[0.4em]">
              <i className="sc-bar" style={{ width: "88%" }} />
              <i className="sc-bar" style={{ width: "64%" }} />
            </div>
            {i === 0 && <Ring t={t} at={0.85} />}
          </article>
        );
      })}

      {/* Suggestions, grouped, under the search box. */}
      <div
        className="sc-card z-20 p-[0.6em] shadow-[var(--frame-shadow)]"
        style={{ ...abs(1.2, 0.2, 23), transformOrigin: "top left", ...t.play(["sc-pop", 0.3, 300], ["sc-out", 0.47, 200]) }}
      >
        <p className="sc-xs sc-muted px-[0.5em] font-semibold">{b.groups[0]}</p>
        <div className="mt-[0.25em] rounded-[0.6em] bg-[var(--subtle)] px-[0.6em] py-[0.45em]" data-t="suggestion">
          <span className="sc-sm font-semibold">{S.course}</span>
        </div>
        <p className="sc-xs sc-muted mt-[0.5em] px-[0.5em] font-semibold">{b.groups[1]}</p>
        <div className="mt-[0.25em] flex items-center gap-[0.5em] px-[0.6em] py-[0.45em]">
          <Glyph d={GLYPH.file} className="sc-muted" />
          <span className="sc-sm">{S.material}</span>
        </div>
      </div>
    </SceneChrome>
  );
}
