import { landing, tourSamples as S } from "@/lib/landing";
import { abs, pm } from "./geometry";
import { CheckMark, Ring } from "./parts";
import Pointer from "./Pointer";
import SceneChrome from "./SceneChrome";
import { Segmented } from "./SummaryScene";
import type { SceneProps } from "./timeline";

export const quizSpec = { duration: 7600, steps: [0, 0.28, 0.58] };

const TICKS = 10;
const SCORED = 8;

/** Choose question types and a mode, answer a question, and watch the score fill. */
export default function QuizScene({ t, labels }: SceneProps) {
  const q = S.quiz;
  return (
    <SceneChrome
      t={t}
      address={landing.motion.scenes.quiz.address}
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
            [0.03, pm(28, 22)],
            [0.11, "type-mixed", true],
            [0.2, "start", true],
            [0.34, pm(30, 24)],
            [0.46, "opt-answer@0.35,0.5", true],
            [0.64, pm(33, 22)],
          ]}
        />
      }
    >
      {/* Setup */}
      <div className="sc-card p-[1em]" style={{ ...abs(1.3, 1.0, 25, 15.5), ...t.play(["sc-out", 0.26, 250]) }}>
        <p className="sc-h">{S.summary.tabs[1]}</p>
        <p className="sc-xs sc-muted mt-[0.8em] font-semibold">{q.typesLabel}</p>
        <div className="mt-[0.35em] flex flex-wrap gap-[0.35em]">
          {q.types.map((type, i) => (
            <span key={type} className="inline-grid" {...(i === 2 ? { "data-t": "type-mixed" } : {})}>
              <span className="sc-pill [grid-area:1/1]" {...(i === 0 ? { "data-on": "" } : {})}>
                {type}
              </span>
              {(i === 0 || i === 2) && (
                <span className="sc-pill [grid-area:1/1]" {...(i === 2 ? { "data-on": "" } : {})} style={t.play(["sc-in", 0.12, 200])}>
                  {type}
                </span>
              )}
            </span>
          ))}
        </div>
        <p className="sc-xs sc-muted mt-[0.8em] font-semibold">{q.modeLabel}</p>
        <div className="mt-[0.35em]">
          <Segmented items={q.modes} on={0} />
        </div>
        <div className="mt-[1em] flex items-center gap-[0.6em]">
          <span className="sc-pill">{q.count}</span>
          <span className="sc-btn" style={t.play(["sc-press", 0.2, 250])} data-t="start">
            {q.start}
          </span>
        </div>
      </div>

      {/* A question, answered */}
      <div className="sc-card p-[1em]" style={{ ...abs(1.3, 1.0, 26.5, 24.4), ...t.play(["sc-up", 0.28, 400]) }}>
        <p className="sc-xs sc-muted">{q.progress}</p>
        <div className="sc-track mt-[0.35em]">
          <i className="sc-fill" />
        </div>
        <p className="sc-sm mt-[0.9em] font-semibold">{q.question}</p>
        <ul className="mt-[0.8em] space-y-[0.45em]">
          {q.options.map((option, i) => {
            const answer = i === q.answer;
            return (
              <li key={option} className="sc-card flex items-center gap-[0.6em] px-[0.7em] py-[0.5em]" {...(answer ? { "data-t": "opt-answer" } : {})}>
                {answer && <span className="absolute inset-0 rounded-[inherit] bg-[var(--subtle)]" style={t.play(["sc-in", 0.47, 250])} />}
                <span className="sc-xs relative grid h-[1.9em] w-[1.9em] place-items-center rounded-full border border-[var(--border)] font-semibold">
                  {String.fromCharCode(65 + i)}
                </span>
                <span className="sc-sm relative flex-1">{option}</span>
                {answer && (
                  <>
                    <span className="sc-check relative" style={t.play(["sc-pop", 0.49, 300])}>
                      <CheckMark />
                    </span>
                    <Ring t={t} at={0.47} />
                  </>
                )}
              </li>
            );
          })}
        </ul>
        <p className="sc-sm mt-[0.8em] rounded-[0.6em] bg-[var(--subtle)] px-[0.7em] py-[0.5em]" style={t.play(["sc-up", 0.52, 350])}>
          {q.correct}
        </p>
      </div>

      {/* The score, filling in */}
      <div className="sc-card grid justify-items-center p-[0.9em]" style={{ ...abs(29.3, 1.0, 8.6, 12.6), ...t.play(["sc-up", 0.3, 400]) }}>
        <p className="sc-xs sc-muted font-semibold">{q.scoreLabel}</p>
        <div className="relative mt-[0.5em] h-[6em] w-[6em]">
          {Array.from({ length: TICKS }, (_, i) => (
            <span key={i} className="absolute left-[2.75em] top-0 h-[1.2em] w-[0.5em] origin-[0.25em_3em]" style={{ transform: `rotate(${i * (360 / TICKS)}deg)` }}>
              <i className="absolute inset-0 rounded-full bg-[var(--subtle)]" />
              {i < SCORED && <i className="absolute inset-0 rounded-full bg-[var(--foreground)]" style={t.play(["sc-in", 0.6 + i * 0.018, 200])} />}
            </span>
          ))}
          <span className="sc-sm absolute inset-0 grid place-items-center font-semibold" style={t.play(["sc-pop", 0.75, 350])}>
            {q.score}
          </span>
        </div>
      </div>
    </SceneChrome>
  );
}
