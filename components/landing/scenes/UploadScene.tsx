import { landing, tourSamples as S } from "@/lib/landing";
import { abs, pm } from "./geometry";
import { CheckMark, GLYPH, Glyph, Ring, Swap } from "./parts";
import Pointer, { DRAG_EASE } from "./Pointer";
import SceneChrome from "./SceneChrome";
import type { SceneProps } from "./timeline";

export const uploadSpec = { duration: 7400, steps: [0, 0.45, 0.72] };

// The PDF is picked up here and dropped in the middle of the zone (em in the content area).
const PICK = [27, 21];
const DROP = [19.5, 6];
const DRAG_START = 0.12;
const DRAG_END = 0.26;
const FILLS: [number, number][] = [
  [0.55, 1200],
  [0.56, 1500],
  [0.57, 1700],
];

/** A PDF dragged onto the drop zone, a folder and a ZIP with it, then the upload panel fills to "Ready". */
export default function UploadScene({ t, labels }: SceneProps) {
  const u = S.upload;
  return (
    <SceneChrome
      t={t}
      address={landing.motion.scenes.upload.address}
      active="Upload"
      labels={labels}
      top={<span className="sc-h">{u.title}</span>}
      overlay={
        <Pointer
          t={t}
          path={[
            [0.04, pm(PICK[0] + 2, PICK[1] + 2)],
            [DRAG_START, "pick", true],
            [DRAG_END, "drop", false, true],
            [0.36, pm(30, 23)],
            [0.48, "upload-btn", true],
            [0.62, pm(14, 25)],
          ]}
        />
      }
    >
      <div className="sc-card grid place-items-center border-dashed text-center" style={{ ...abs(1.3, 1.2, 36.5, 9.5), borderColor: "var(--field-border)" }}>
        <div>
          <Glyph d={GLYPH.upload} className="mx-auto" />
          <p className="sc-sm mt-[0.4em] font-semibold">{u.drop}</p>
          <span className="sc-pill mt-[0.6em]">{u.choose}</span>
        </div>
        <Ring t={t} at={DRAG_END} until={0.34} />
      </div>

      {/* Where the file is picked up and dropped (targets for the pointer). */}
      <span data-t="pick" style={abs(PICK[0] - 0.5, PICK[1] - 0.5, 1, 1)} />
      <span data-t="drop" style={abs(DROP[0] - 0.5, DROP[1] - 0.5, 1, 1)} />

      {/* The dragged PDF rides along with the pointer, then goes into the list. */}
      <div
        className="z-10"
        style={{
          ...abs(DROP[0] - 5.5, DROP[1] - 1.6, 11, 3.2),
          ["--fx" as string]: `${PICK[0] - DROP[0]}em`,
          ["--fy" as string]: `${PICK[1] - DROP[1]}em`,
          ...t.play(["sc-drag", DRAG_START, t.ms(DRAG_END - DRAG_START), DRAG_EASE]),
        }}
      >
        <div className="sc-card flex h-full items-center gap-[0.5em] px-[0.7em] shadow-[var(--frame-shadow)]" style={t.play(["sc-in", 0.04, 250], ["sc-out", 0.27, 200])}>
          <Glyph d={GLYPH.file} />
          <span className="sc-sm truncate font-semibold">{u.files[0][0]}</span>
        </div>
      </div>

      {/* The batch: the PDF, a folder and a ZIP. */}
      <ul style={abs(1.3, 11.6, 36.5)} className="space-y-[0.45em]">
        {u.files.map(([name, size], i) => (
          <li key={name} className="sc-card flex items-center gap-[0.6em] px-[0.8em] py-[0.5em]" style={t.play(["sc-up", 0.3 + i * 0.04, 350])}>
            <Glyph d={name.endsWith("/") ? GLYPH.folder : GLYPH.file} />
            <span className="sc-sm flex-1 font-medium">{name}</span>
            <span className="sc-xs sc-muted">{size}</span>
          </li>
        ))}
      </ul>
      <span className="sc-btn" style={{ ...abs(1.3, 21.6), ...t.play(["sc-in", 0.4, 250], ["sc-press", 0.48, 250]) }} data-t="upload-btn">
        {u.button}
      </span>

      {/* The upload panel slides down and fills. */}
      <div className="sc-card z-20 p-[0.8em] shadow-[var(--frame-shadow)]" style={{ ...abs(21.2, 0.5, 16.8), ...t.play(["sc-down", 0.52, 400]) }}>
        <p className="sc-sm font-semibold">{u.panel}</p>
        <ul className="mt-[0.5em] space-y-[0.6em]">
          {u.files.map(([name], i) => {
            const [start, ms] = FILLS[i];
            const done = start + ms / t.duration;
            return (
              <li key={name}>
                <div className="flex items-center gap-[0.4em]">
                  <span className="sc-xs flex-1 truncate">{name}</span>
                  <Swap
                    t={t}
                    at={done}
                    from={<span className="sc-xs sc-muted">…</span>}
                    to={
                      <span className="sc-check">
                        <CheckMark />
                      </span>
                    }
                  />
                </div>
                <div className="sc-track mt-[0.3em]">
                  <i className="sc-fill" style={t.play(["sc-grow-x", start, ms, "cubic-bezier(0.4, 0, 0.2, 1)"])} />
                </div>
              </li>
            );
          })}
        </ul>
        <p className="sc-xs mt-[0.7em] font-semibold" style={t.play(["sc-in", 0.79, 300])}>
          {u.ready}
        </p>
      </div>
    </SceneChrome>
  );
}
