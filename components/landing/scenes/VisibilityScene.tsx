import { landing, tourSamples as S } from "@/lib/landing";
import { REPORT_REASONS } from "@/lib/moderation";
import { abs, pm } from "./geometry";
import { CheckMark, GLYPH, Glyph, Swap } from "./parts";
import Pointer from "./Pointer";
import SceneChrome from "./SceneChrome";
import type { SceneProps } from "./timeline";

export const visibilitySpec = { duration: 7800, steps: [0, 0.38, 0.68] };

const FLIP = 0.14;
const SENT = 0.66;

/** Your upload switched from private to public; on someone else's, Report opens the dialog and a report is sent. */
export default function VisibilityScene({ t, labels }: SceneProps) {
  const v = S.visibility;
  return (
    <SceneChrome
      t={t}
      address={landing.motion.scenes.visibility.address}
      active="Browse"
      labels={labels}
      top={<span className="sc-sm font-semibold">{S.course}</span>}
      overlay={
        <Pointer
          t={t}
          path={[
            [0.02, pm(14, 24)],
            [0.13, "toggle", true],
            [0.32, pm(30, 20)],
            [0.43, "report-btn", true],
            [0.56, "reason@0.06,0.5", true],
            [0.64, "send-report", true],
            [0.78, pm(34, 26)],
          ]}
        />
      }
    >
      {/* Your upload */}
      <div className="sc-card p-[1em]" style={abs(1.3, 1.0, 17.6, 24.2)}>
        <p className="sc-xs sc-muted font-semibold">{v.mine}</p>
        <p className="sc-sm mt-[0.4em] font-semibold">{S.material}</p>
        <p className="sc-xs sc-muted mt-[0.2em]">{S.courseCode}</p>
        <div className="mt-[1.2em] flex items-center gap-[0.7em] border-t border-[var(--border)] pt-[1em]">
          <span className="relative block h-[1.9em] w-[3.4em] rounded-full bg-[var(--subtle)]" data-t="toggle">
            <i className="absolute inset-0 rounded-full bg-[var(--primary)]" style={t.play(["sc-in", FLIP, 250])} />
            <i
              className="absolute left-[0.2em] top-[0.2em] h-[1.5em] w-[1.5em] rounded-full bg-[var(--card)] shadow-[var(--frame-shadow)]"
              style={{ ["--dx" as string]: "1.5em", ...t.play(["sc-move", FLIP, 300]) }}
            />
          </span>
          <span className="sc-sm font-semibold">
            <Swap
              t={t}
              at={FLIP + 0.01}
              from={
                <span className="inline-flex items-center gap-[0.35em]">
                  <Glyph d={GLYPH.lock} />
                  {v.private}
                </span>
              }
              to={
                <span className="inline-flex items-center gap-[0.35em]">
                  <Glyph d={GLYPH.globe} />
                  {v.public}
                </span>
              }
            />
          </span>
        </div>
        <p className="sc-xs sc-muted mt-[0.5em]">
          <Swap t={t} at={FLIP + 0.01} from={v.privateHint} to={v.publicHint} />
        </p>
      </div>

      {/* Someone else's */}
      <div className="sc-card flex flex-col p-[1em]" style={abs(20.1, 1.0, 17.7, 24.2)}>
        <p className="sc-xs sc-muted font-semibold">{v.other}</p>
        <p className="sc-sm mt-[0.4em] font-semibold">{v.otherTitle}</p>
        <p className="sc-xs sc-muted mt-[0.2em]">{S.courseCode}</p>
        <div className="mt-[0.9em] space-y-[0.4em]">
          <i className="sc-bar" style={{ width: "92%" }} />
          <i className="sc-bar" style={{ width: "76%" }} />
          <i className="sc-bar" style={{ width: "84%" }} />
        </div>
        <span className="sc-btn sc-btn-2 mt-auto self-start" data-t="report-btn" style={t.play(["sc-press", 0.43, 250])}>
          <Glyph d={GLYPH.flag} />
          {v.report}
        </span>
      </div>

      {/* The report dialog */}
      <div className="sc-card z-20 p-[1.1em] shadow-[var(--frame-shadow)]" style={{ ...abs(7.4, 2.4, 24.4, 21.6), ...t.play(["sc-pop", 0.45, 300]) }}>
        <p className="sc-h">{v.reportTitle}</p>
        <div className="grid">
          <div className="[grid-area:1/1]" style={t.play(["sc-out", SENT, 200])}>
            <ul className="mt-[0.7em] space-y-[0.3em]">
              {REPORT_REASONS.map((reason, i) => (
                <li key={reason.id} className="flex items-center gap-[0.6em] rounded-[0.6em] px-[0.4em] py-[0.25em]" {...(i === 1 ? { "data-t": "reason" } : {})}>
                  <span className="relative grid h-[1.2em] w-[1.2em] shrink-0 place-items-center rounded-full border-[0.12em] border-[var(--field-border)]">
                    {i === 1 && <i className="h-[0.55em] w-[0.55em] rounded-full bg-[var(--foreground)]" style={t.play(["sc-pop", 0.56, 250])} />}
                  </span>
                  <span className="sc-sm">{reason.label}</span>
                </li>
              ))}
            </ul>
            <span className="sc-btn mt-[0.9em]" data-t="send-report" style={t.play(["sc-press", 0.64, 250])}>
              {v.send}
            </span>
          </div>
          <div className="grid place-items-center text-center [grid-area:1/1]" style={t.play(["sc-pop", SENT + 0.01, 350])}>
            <div>
              <span className="sc-check mx-auto h-[2.2em] w-[2.2em]">
                <CheckMark />
              </span>
              <p className="sc-sm mt-[0.7em] font-semibold">{v.thanks}</p>
            </div>
          </div>
        </div>
      </div>
    </SceneChrome>
  );
}
