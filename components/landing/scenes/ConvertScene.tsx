import { landing, tourSamples as S } from "@/lib/landing";
import { abs, pm } from "./geometry";
import { CheckMark, GLYPH, Glyph, Swap } from "./parts";
import Pointer from "./Pointer";
import SceneChrome from "./SceneChrome";
import type { SceneProps } from "./timeline";

export const convertSpec = { duration: 7400, steps: [0, 0.3, 0.62] };

const FILL_START = 0.35;
const FILL_END = 0.58;

/** Choose a file and a format, convert (a progress bar), and the file changes format, ready to download. */
export default function ConvertScene({ t, labels }: SceneProps) {
  const c = S.convert;
  return (
    <SceneChrome
      t={t}
      address={landing.motion.scenes.convert.address}
      active="Convert files"
      labels={labels}
      top={<span className="sc-h">{c.title}</span>}
      overlay={
        <Pointer
          t={t}
          path={[
            [0.02, pm(28, 22)],
            [0.12, "select", true],
            [0.22, "opt-pdf", true],
            [0.32, "convert-btn", true],
            [0.45, pm(30, 24)],
            [0.76, "download", true],
          ]}
        />
      }
    >
      <div className="sc-card flex items-center gap-[0.8em] px-[1em]" style={{ ...abs(1.3, 1.0, 36.5, 4.8), ...t.play(["sc-up", 0.03, 350]) }}>
        <span className="sc-xs inline-grid font-bold tracking-wide">
          <span className="grid h-[2.6em] w-[3.6em] place-items-center rounded-[0.5em] border border-[var(--border)] [grid-area:1/1]" style={t.play(["sc-out", 0.6, 200])}>
            PPTX
          </span>
          <span className="grid h-[2.6em] w-[3.6em] place-items-center rounded-[0.5em] bg-[var(--primary)] text-[var(--on-primary)] [grid-area:1/1]" style={t.play(["sc-pop", 0.6, 350])}>
            PDF
          </span>
        </span>
        <span className="sc-sm flex-1 font-semibold">
          <Swap t={t} at={0.6} from={`${c.file}.pptx`} to={`${c.file}.pdf`} />
        </span>
        <span className="sc-xs sc-muted">{c.size}</span>
      </div>

      <div className="flex items-center gap-[0.7em]" style={abs(1.3, 7.2)}>
        <span className="sc-sm font-semibold">{c.to}</span>
        <span className="sc-input" data-t="select" style={{ width: "9em" }}>
          <span className="flex-1">
            <Swap t={t} at={0.23} from={<span className="sc-muted">…</span>} to={c.formats[0]} />
          </span>
          <Glyph d={GLYPH.chevron} className="sc-muted" />
        </span>
      </div>
      <span className="sc-btn" style={{ ...abs(1.3, 10.4), ...t.play(["sc-press", 0.32, 250]) }} data-t="convert-btn">
        {c.convert}
      </span>

      <div style={{ ...abs(1.3, 14, 36.5), ...t.play(["sc-in", 0.34, 250]) }}>
        <div className="flex items-center justify-between">
          <span className="sc-sm">{`${c.file}.pdf`}</span>
          <Swap
            t={t}
            at={FILL_END + 0.01}
            from={<span className="sc-xs sc-muted">…</span>}
            to={
              <span className="sc-xs inline-flex items-center gap-[0.4em] font-semibold">
                <span className="sc-check">
                  <CheckMark />
                </span>
                {c.ready}
              </span>
            }
          />
        </div>
        <div className="sc-track mt-[0.5em]">
          <i className="sc-fill" style={t.play(["sc-grow-x", FILL_START, t.ms(FILL_END - FILL_START), "cubic-bezier(0.4, 0, 0.2, 1)"])} />
        </div>
      </div>
      <span className="sc-btn" style={{ ...abs(1.3, 18), ...t.play(["sc-pop", 0.62, 350], ["sc-press", 0.76, 250]) }} data-t="download">
        <Glyph d={GLYPH.download} />
        {c.download}
      </span>

      {/* The format menu */}
      <div
        className="sc-card z-20 p-[0.35em] shadow-[var(--frame-shadow)]"
        style={{ ...abs(7.1, 9.6, 9), transformOrigin: "top left", ...t.play(["sc-pop", 0.14, 250], ["sc-out", 0.25, 200]) }}
      >
        {c.formats.map((format, i) => (
          <p key={format} className="sc-sm rounded-[0.5em] px-[0.6em] py-[0.35em]" style={i === 0 ? { background: "var(--subtle)" } : undefined} {...(i === 0 ? { "data-t": "opt-pdf" } : {})}>
            {format}
          </p>
        ))}
      </div>
    </SceneChrome>
  );
}
