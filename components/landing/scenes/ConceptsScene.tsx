import { landing, tourSamples as S } from "@/lib/landing";
import { abs, pm } from "./geometry";
import { Ring, Swap } from "./parts";
import Pointer from "./Pointer";
import SceneChrome from "./SceneChrome";
import type { SceneProps } from "./timeline";

export const conceptsSpec = { duration: 7600, steps: [0, 0.2, 0.58] };

// Card height, the gap, and the explanation's height (em): the cards below start
// where they'd be if it were closed, and slide down when it opens.
const CARD = 3.6;
const GAP = 0.4;
const OPEN = 7;
const TOP = 3.8;

/** Only the term shows; tap a card and its explanation opens, the cards below make room. */
export default function ConceptsScene({ t, labels }: SceneProps) {
  const c = S.concepts;
  const first = c.items[0];
  const openAt = 0.24;
  return (
    <SceneChrome
      t={t}
      address={landing.motion.scenes.concepts.address}
      active="browse"
      labels={labels}
      top={
        <>
          <span className="sc-sm truncate font-semibold">{S.material}</span>
          <span className="sc-pill ml-auto">{S.courseCode}</span>
        </>
      }
      overlay={
        <Pointer
          t={t}
          path={[
            [0.03, pm(30, 25)],
            [0.22, "concept-0@0.88,0.5", true],
            [0.42, pm(33, 27)],
            [0.64, "why@0.5,0.5"],
          ]}
        />
      }
    >
      <p className="sc-h" style={abs(1.3, 1.0)}>
        {c.title}
      </p>
      <span className="sc-pill" style={abs(31.2, 0.9)}>
        {c.showAll}
      </span>

      {c.items.map((item, i) => {
        const y = i === 0 ? TOP : TOP + CARD + GAP + OPEN + GAP + (i - 1) * (CARD + GAP);
        const slide = i === 0 ? undefined : { ["--from-y" as string]: `-${OPEN + GAP}em`, ...t.play(["sc-shift", openAt, 500]) };
        return (
          <div key={item.term} className="sc-card flex items-center gap-[0.8em] px-[0.9em]" style={{ ...abs(1.3, y, 36.5, CARD), ...slide }} {...(i === 0 ? { "data-t": "concept-0" } : {})}>
            <span className="sc-xs grid h-[2em] w-[2em] place-items-center rounded-full bg-[var(--subtle)] font-semibold">{i + 1}</span>
            <span className="sc-sm flex-1 font-semibold">{item.term}</span>
            <span className="sc-xs sc-muted">{i === 0 ? <Swap t={t} at={openAt} from={c.reveal} to={c.hide} /> : c.reveal}</span>
          </div>
        );
      })}

      {/* The first card's explanation */}
      <div className="rounded-[0.9em] bg-[var(--subtle)] px-[1em] py-[0.8em]" style={{ ...abs(1.3, TOP + CARD + GAP, 36.5, OPEN), ...t.play(["sc-up", openAt + 0.02, 400]) }}>
        <p className="sc-sm">{first.definition}</p>
        <p className="sc-xs mt-[0.8em] font-semibold">{c.why}</p>
        <p className="sc-sm sc-muted relative mt-[0.2em] inline-block rounded-[0.4em]" data-t="why">
          {first.why}
          <Ring t={t} at={0.62} />
        </p>
      </div>
    </SceneChrome>
  );
}
