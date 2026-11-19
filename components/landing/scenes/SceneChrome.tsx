import { landing } from "@/lib/landing";
import AppFrame from "../AppFrame";
import Icon, { type IconName } from "../Icon";
import type { Anim, Timeline } from "./timeline";

const NAV: { id: IconName; label: string }[] = [
  { id: "browse", label: "Browse" },
  { id: "library", label: "Library" },
  { id: "upload", label: "Upload" },
  { id: "convert", label: "Convert" },
];

/** The floating step label ("1 Upload"), changing with the story. */
export function StepLabels({ t, labels }: { t: Timeline; labels: string[] }) {
  return (
    <div className="sc-steps" aria-hidden="true">
      {labels.map((label, i) => {
        const next = t.steps[i + 1];
        const anims: Anim[] = [i === 0 ? ["sc-in", 0, 1] : ["sc-pop", t.steps[i], 350]];
        if (next !== undefined) anims.push(["sc-out", next, 250]);
        return (
          <span key={label} style={t.play(...anims)}>
            <b>{i + 1}</b>
            {label}
          </span>
        );
      })}
    </div>
  );
}

/**
 * A scene's window: the address bar, the app's sidebar stub (with the active
 * section), a top bar and the content, plus the step label, the sample notice and
 * an overlay (the pointer) on top. Sized in em of the canvas (scenes.css).
 */
export default function SceneChrome({
  t,
  address,
  active,
  labels,
  top,
  overlay,
  children,
}: {
  t: Timeline;
  address: string;
  active?: IconName;
  labels: string[];
  top: React.ReactNode;
  overlay?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <AppFrame address={address}>
      <div className="sc-canvas">
        <aside className="sc-side">
          <span className="sc-logo">UniShare</span>
          {NAV.map((n) => (
            <span key={n.id} className="sc-nav" {...(n.id === active ? { "data-active": "" } : {})}>
              <Icon name={n.id} className="" />
              {n.label}
            </span>
          ))}
        </aside>
        <div className="sc-top">{top}</div>
        <div className="sc-main">{children}</div>
        <StepLabels t={t} labels={labels} />
        <span className="sc-sample">{landing.motion.sample}</span>
        {overlay}
      </div>
    </AppFrame>
  );
}
