import Logo from "@/components/Logo";
import { landing } from "@/lib/landing";
import AppFrame from "../AppFrame";
import { NAV, type NavLabel } from "./nav";
import type { Anim, Timeline } from "./timeline";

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
 * A scene's window: the address bar, the app's sidebar stub (the real sidebar's items,
 * nav.tsx, with the scene's own item highlighted), a top bar and the content, plus
 * the step label, the sample notice and an overlay (the pointer) on top. Sized in em of
 * the canvas (scenes.css).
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
  /** The sidebar item this scene belongs to (as the real sidebar would highlight it). */
  active?: NavLabel;
  labels: string[];
  top: React.ReactNode;
  overlay?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <AppFrame address={address}>
      <div className="sc-canvas">
        <aside className="sc-side" aria-hidden="true">
          <span className="sc-logo">
            <Logo size="inherit" animate={false} />
          </span>
          {NAV.map((item) => (
            <span key={item.label} className="sc-nav" {...(item.label === active ? { "data-active": "" } : {})}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                {item.icon}
              </svg>
              {item.label}
            </span>
          ))}
        </aside>
        <div className="sc-top" aria-hidden="true">
          {top}
        </div>
        <div className="sc-main">{children}</div>
        <StepLabels t={t} labels={labels} />
        <span className="sc-sample" aria-hidden="true">
          {landing.motion.sample}
        </span>
        {overlay}
      </div>
    </AppFrame>
  );
}
