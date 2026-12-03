"use client";

import { useState } from "react";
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

/**
 * Only the term shows; tap a card and its explanation opens, the cards below make room.
 * It plays a short story by itself (a pointer taps the first card), and it is the one
 * scene a visitor can use: tapping any card stops the story at its end and hands the
 * cards over (one explanation open at a time, as the story left it). The tour is told
 * (onInteract), so autoplay stays off.
 */
export default function ConceptsScene({ t, labels, onInteract }: SceneProps) {
  const c = S.concepts;
  const openAt = 0.24;
  // undefined: the story is playing. Otherwise the visitor's: which card is open (null: none).
  const [open, setOpen] = useState<number | null | undefined>(undefined);
  const manual = open !== undefined;

  const tap = (i: number) => {
    onInteract?.();
    setOpen((now) => (now === undefined ? i : now === i ? null : i));
  };
  const rowTop = (i: number) => TOP + i * (CARD + GAP);
  // Cards after the open one move down to make room.
  const shift = (i: number) => (manual && open !== null && open < i ? OPEN + GAP : 0);

  return (
    <SceneChrome
      t={t}
      address={landing.motion.scenes.concepts.address}
      active="Browse"
      labels={labels}
      top={
        <>
          <span className="sc-sm truncate font-semibold">{S.material}</span>
          <span className="sc-pill ml-auto">{S.courseCode}</span>
        </>
      }
      overlay={
        manual ? null : (
          <Pointer
            t={t}
            path={[
              [0.03, pm(30, 25)],
              [0.22, "concept-0@0.88,0.5", true],
              [0.42, pm(33, 27)],
              [0.64, "why@0.5,0.5"],
            ]}
          />
        )
      }
    >
      <p className="sc-h" style={abs(1.3, 1.0)}>
        {c.title}
      </p>
      <span className="sc-pill" style={abs(31.2, 0.9)} aria-hidden="true">
        {c.showAll}
      </span>

      {c.items.map((item, i) => {
        const isOpen = manual && open === i;
        // The story: the first card opens by itself and the others make room. Afterwards: where the visitor's taps put them.
        const place = manual
          ? { ...abs(1.3, rowTop(i), 36.5, CARD), transform: shift(i) ? `translateY(${shift(i)}em)` : undefined }
          : {
              ...abs(1.3, i === 0 ? TOP : TOP + CARD + GAP + OPEN + GAP + (i - 1) * (CARD + GAP), 36.5, CARD),
              ...(i === 0 ? {} : { ["--from-y" as string]: `-${OPEN + GAP}em`, ...t.play(["sc-shift", openAt, 500]) }),
            };
        return (
          <button
            key={item.term}
            type="button"
            onClick={() => tap(i)}
            aria-expanded={manual ? isOpen : undefined}
            aria-controls={manual ? `concept-${i}-why` : undefined}
            className={`sc-card flex w-full cursor-pointer items-center gap-[0.8em] px-[0.9em] text-left ${manual ? "sc-slide" : ""}`}
            style={place}
            data-t={`concept-${i}`}
          >
            <span className="sc-xs grid h-[2em] w-[2em] place-items-center rounded-full bg-[var(--subtle)] font-semibold">{i + 1}</span>
            <span className="sc-sm flex-1 font-semibold">{item.term}</span>
            <span className="sc-xs sc-muted">{manual ? (isOpen ? c.hide : c.reveal) : i === 0 ? <Swap t={t} at={openAt} from={c.reveal} to={c.hide} /> : c.reveal}</span>
          </button>
        );
      })}

      {/* The story's explanation of the first card (a picture while it plays) */}
      {!manual && (
        <div className="rounded-[0.9em] bg-[var(--subtle)] px-[1em] py-[0.8em]" aria-hidden="true" style={{ ...abs(1.3, TOP + CARD + GAP, 36.5, OPEN), ...t.play(["sc-up", openAt + 0.02, 400]) }}>
          <p className="sc-sm">{c.items[0].definition}</p>
          <p className="sc-xs mt-[0.8em] font-semibold">{c.why}</p>
          <p className="sc-sm sc-muted relative mt-[0.2em] inline-block rounded-[0.4em]" data-t="why">
            {c.items[0].why}
            <Ring t={t} at={0.62} />
          </p>
        </div>
      )}

      {/* The visitor's: each concept's explanation, shown while its card is open */}
      {manual &&
        c.items.map((item, i) => (
          <div
            key={item.term}
            id={`concept-${i}-why`}
            className="sc-reveal rounded-[0.9em] bg-[var(--subtle)] px-[1em] py-[0.8em]"
            style={abs(1.3, rowTop(i) + CARD + GAP, 36.5, OPEN)}
            {...(open === i ? { "data-open": "" } : {})}
          >
            <p className="sc-sm">{item.definition}</p>
            <p className="sc-xs mt-[0.8em] font-semibold">{c.why}</p>
            <p className="sc-sm sc-muted mt-[0.2em]">{item.why}</p>
          </div>
        ))}
    </SceneChrome>
  );
}
