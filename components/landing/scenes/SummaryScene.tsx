import { landing, tourSamples as S } from "@/lib/landing";
import { abs, pm } from "./geometry";
import { Typed } from "./parts";
import Pointer from "./Pointer";
import SceneChrome from "./SceneChrome";
import type { SceneProps } from "./timeline";

export const summarySpec = { duration: 7600, steps: [0, 0.22, 0.68] };

/** A segmented choice (study guide / exam prep, lengths) with one option on. */
export function Segmented({ items, on }: { items: readonly string[]; on: number }) {
  return (
    <span className="inline-flex gap-[0.2em] rounded-full bg-[var(--subtle)] p-[0.2em]">
      {items.map((item, i) => (
        <span key={item} className="sc-pill" style={i === on ? undefined : { background: "transparent", borderColor: "transparent" }}>
          {item}
        </span>
      ))}
    </span>
  );
}

/** Choose a summary, generate it: it's written as you watch and the key fact stands out. */
export default function SummaryScene({ t, labels }: SceneProps) {
  const s = S.summary;
  const lineAt = (i: number) => 0.33 + i * 0.08;
  return (
    <SceneChrome
      t={t}
      address={landing.motion.scenes.summary.address}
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
            [0.03, pm(30, 20)],
            [0.08, "tab-summary", true],
            [0.17, "generate", true],
            [0.32, pm(34, 23)],
            [0.72, "keyline@0.55,0.5"],
          ]}
        />
      }
    >
      <div className="flex gap-[0.3em]" style={abs(1.3, 1.0)}>
        {s.tabs.map((tab, i) => (
          <span key={tab} className="sc-pill" {...(i === 0 ? { "data-on": "", "data-t": "tab-summary" } : {})}>
            {tab}
          </span>
        ))}
      </div>
      <div className="flex items-center gap-[0.6em]" style={abs(1.3, 3.5)}>
        <Segmented items={s.formats} on={0} />
        <Segmented items={s.lengths} on={1} />
      </div>
      <span className="sc-btn" style={{ ...abs(32.1, 3.55), ...t.play(["sc-press", 0.17, 250]) }} data-t="generate">
        {s.generate}
      </span>

      <div className="sc-card p-[1.1em]" style={{ ...abs(1.3, 6.9, 36.5, 18.6), ...t.play(["sc-up", 0.22, 400]) }}>
        <p className="sc-h">
          <Typed t={t} at={0.26} ms={450}>
            {s.heading}
          </Typed>
        </p>
        <ul className="mt-[0.7em] space-y-[0.55em]">
          {s.lines.map((line, i) => (
            <li key={line} className="flex gap-[0.6em]">
              <span className="mt-[0.55em] h-[0.4em] w-[0.4em] shrink-0 rounded-full bg-[var(--foreground)]" />
              <span className="sc-sm relative" {...(i === 1 ? { "data-t": "keyline" } : {})}>
                {i === 1 && <span className="absolute -inset-x-[0.3em] -inset-y-[0.15em] rounded-[0.35em] bg-[var(--subtle)]" style={t.play(["sc-in", 0.72, 400])} />}
                <span className="relative">
                  <Typed t={t} at={lineAt(i)} ms={560}>
                    {i === 1 ? <strong className="font-semibold">{line}</strong> : line}
                  </Typed>
                </span>
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-[1em] rounded-[0.7em] border border-dashed border-[var(--field-border)] p-[0.7em]" style={t.play(["sc-up", 0.66, 400])}>
          <p className="sc-xs font-semibold">{s.examTitle}</p>
          <p className="sc-sm sc-muted mt-[0.2em]">{s.exam}</p>
        </div>
      </div>
    </SceneChrome>
  );
}
