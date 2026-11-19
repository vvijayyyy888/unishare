import { landing, tourSamples as S } from "@/lib/landing";
import { abs, pm } from "./geometry";
import { CheckMark, Ring, Swap } from "./parts";
import Pointer, { DRAG_EASE } from "./Pointer";
import SceneChrome from "./SceneChrome";
import type { SceneProps } from "./timeline";

export const mindmapSpec = { duration: 7800, steps: [0, 0.45, 0.74] };

// The map's centre and arm length (em in the content area), and each branch's angle.
const C = [18.5, 15];
const R = 12;
const ANGLES = [200, -20, 160, 20];
// The last branch is dragged from 20° to 55°.
const DRAGGED = 3;
const SWING_TO = 55;
const GRAB = 0.48;
const RELEASE = 0.64;

const at = (deg: number) => pm(C[0] + R * Math.cos((deg * Math.PI) / 180), C[1] + R * Math.sin((deg * Math.PI) / 180));

/**
 * The map grows from the main topic, a branch is dragged to a new place, then the
 * map is saved. Each branch is an arm turning around the centre with its label at
 * the end, turned back so it stays upright: dragging is a rotation, nothing else.
 */
export default function MindMapScene({ t, labels }: SceneProps) {
  const m = S.mindmap;
  return (
    <SceneChrome
      t={t}
      address={landing.motion.scenes.mindmap.address}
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
            [0.44, at(ANGLES[DRAGGED])],
            [GRAB, at(ANGLES[DRAGGED]), true],
            [RELEASE, at(SWING_TO), false, true],
            [0.7, pm(32, 21)],
            [0.78, "save", true],
          ]}
        />
      }
    >
      <div className="flex items-center gap-[0.4em]" style={abs(24.2, 0.9)}>
        <span className="sc-pill">{m.download}</span>
        <span className="sc-btn" data-t="save" style={t.play(["sc-press", 0.78, 250])}>
          <Swap
            t={t}
            at={0.8}
            from={m.save}
            to={
              <span className="inline-flex items-center gap-[0.35em]">
                <CheckMark />
                {m.saved}
              </span>
            }
          />
        </span>
      </div>

      {m.branches.map((branch, i) => {
        const dragged = i === DRAGGED;
        const swing = { ["--a0" as string]: `${ANGLES[i]}deg`, ["--a1" as string]: `${SWING_TO}deg` };
        const armStyle: React.CSSProperties = dragged
          ? { ...swing, ...t.play(["sc-swing", GRAB, t.ms(RELEASE - GRAB), DRAG_EASE]) }
          : { transform: `rotate(${ANGLES[i]}deg)` };
        const holderStyle: React.CSSProperties = dragged
          ? { ...swing, ...t.play(["sc-swing-back", GRAB, t.ms(RELEASE - GRAB), DRAG_EASE]) }
          : { transform: `rotate(${-ANGLES[i]}deg)` };
        return (
          <div key={branch} style={{ ...abs(C[0], C[1], R, 0), transformOrigin: "0 0", ...armStyle }}>
            <i className="sc-grow-from-left absolute left-0 top-[-0.07em] h-[0.14em] w-full rounded-full bg-[var(--field-border)]" style={t.play(["sc-grow-x", 0.1 + i * 0.05, 450])} />
            <div className="absolute top-0" style={{ left: `${R}em`, transformOrigin: "0 0", ...holderStyle }}>
              <div className="absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2">
                <span className="sc-pill relative px-[1em] py-[0.45em] shadow-[var(--frame-shadow)]" style={t.play(["sc-pop", 0.16 + i * 0.05, 350])}>
                  {branch}
                  {dragged && <Ring t={t} at={GRAB - 0.01} until={RELEASE + 0.02} />}
                </span>
              </div>
            </div>
          </div>
        );
      })}

      <div className="grid place-items-center" style={abs(C[0] - 6, C[1] - 1.45, 12, 2.9)}>
        <span className="sc-btn px-[1.3em] py-[0.6em]" style={t.play(["sc-pop", 0.04, 400])}>
          {m.center}
        </span>
      </div>
    </SceneChrome>
  );
}
