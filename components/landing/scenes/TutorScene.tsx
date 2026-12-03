import { landing, tourSamples as S } from "@/lib/landing";
import { abs, pm } from "./geometry";
import { GLYPH, Glyph, Typed } from "./parts";
import Pointer from "./Pointer";
import SceneChrome from "./SceneChrome";
import type { SceneProps } from "./timeline";

export const tutorSpec = { duration: 7400, steps: [0, 0.32, 0.5] };

/** A question typed and sent, the tutor "typing", and the answer arriving line by line. */
export default function TutorScene({ t, labels }: SceneProps) {
  const c = S.tutor;
  const lineAt = (i: number) => 0.53 + i * 0.08;
  return (
    <SceneChrome
      t={t}
      address={landing.motion.scenes.tutor.address}
      active="Browse"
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
            [0.02, pm(30, 20)],
            [0.07, "input@0.3,0.5", true],
            [0.29, "send", true],
            [0.42, pm(33, 14)],
          ]}
        />
      }
    >
      <div className="sc-card flex flex-col p-[1em]" style={abs(1.3, 0.8, 36.5, 24.2)}>
        <div className="flex-1 space-y-[0.7em]">
          <p className="sc-sm max-w-[80%] rounded-[1em] rounded-tl-[0.3em] bg-[var(--subtle)] px-[0.9em] py-[0.55em]">{c.hello}</p>
          <p className="sc-sm ml-auto w-fit max-w-[80%] rounded-[1em] rounded-tr-[0.3em] bg-[var(--primary)] px-[0.9em] py-[0.55em] text-[var(--on-primary)]" style={t.play(["sc-up", 0.32, 350])}>
            {c.question}
          </p>
          <div className="grid">
            {/* The tutor is writing… */}
            <span className="flex w-fit gap-[0.3em] rounded-[1em] bg-[var(--subtle)] px-[0.9em] py-[0.75em] [grid-area:1/1]" style={t.play(["sc-in", 0.36, 200], ["sc-out", 0.5, 150])}>
              {[0, 1, 2].map((i) => (
                <i key={i} className="block h-[0.45em] w-[0.45em] rounded-full bg-[var(--foreground)]" style={{ animation: `sc-dot 0.7s var(--sc-ease-in-out) ${t.ms(0.37) + i * 140}ms 3` }} />
              ))}
            </span>
            <div className="sc-sm max-w-[88%] rounded-[1em] rounded-tl-[0.3em] bg-[var(--subtle)] px-[0.9em] py-[0.6em] [grid-area:1/1]" style={t.play(["sc-up", 0.5, 350])}>
              {c.answer.map((line, i) => (
                <span key={line} className="block">
                  <Typed t={t} at={lineAt(i)} ms={560} cover="var(--subtle)">
                    {line}
                  </Typed>
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-[0.5em]">
          <div className="sc-input flex-1" data-t="input">
            <span className="grid min-w-0 flex-1">
              <span className="sc-muted truncate [grid-area:1/1]" style={t.play(["sc-out", 0.08, 150], ["sc-in", 0.33, 200])}>
                {c.placeholder}
              </span>
              <span className="truncate [grid-area:1/1]" style={t.play(["sc-in", 0.08, 1], ["sc-out", 0.31, 150])}>
                <Typed t={t} at={0.09} ms={1400} cover="var(--field)">
                  {c.question}
                </Typed>
              </span>
            </span>
          </div>
          <span className="grid h-[2.2em] w-[2.2em] place-items-center rounded-full bg-[var(--primary)] text-[var(--on-primary)]" data-t="send" style={t.play(["sc-press", 0.29, 250])}>
            <Glyph d={GLYPH.send} />
          </span>
        </div>
      </div>
    </SceneChrome>
  );
}
