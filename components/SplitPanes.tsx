"use client";

import { useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

const noSubscribe = () => () => {};

export type PaneTab = "file" | "study";

const STORAGE_KEY = "unishare:material-split";
const MIN = 28;
const MAX = 72;
const clamp = (n: number) => Math.min(MAX, Math.max(MIN, n));

function readWidth(): number | null {
  try {
    const n = Number(localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(n) && n > 0 ? clamp(n) : null;
  } catch {
    return null;
  }
}

function saveWidth(n: number) {
  try {
    localStorage.setItem(STORAGE_KEY, String(Math.round(n * 10) / 10));
  } catch {
    // Private mode or storage blocked: the width just isn't remembered.
  }
}

/**
 * Two panes side by side on wide screens, with a draggable (and keyboard
 * resizable) divider whose position is remembered. On narrower screens they
 * become two tabs. Both panes stay mounted, so switching keeps their state.
 */
export default function SplitPanes({
  left,
  right,
  tab,
  onTabChange,
}: {
  left: ReactNode;
  right: ReactNode;
  tab: PaneTab;
  onTabChange: (tab: PaneTab) => void;
}) {
  // The remembered width is read on the client only (null on the server), so hydration matches.
  const saved = useSyncExternalStore(noSubscribe, readWidth, () => null);
  const [chosen, setWidth] = useState<number | null>(null);
  const width = chosen ?? saved ?? 50;
  const [dragging, setDragging] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const id = useId();

  // The latest width while dragging: the pointer can be released before React re-renders the last move.
  const live = useRef(50);

  function moveTo(clientX: number) {
    const rect = container.current?.getBoundingClientRect();
    if (!rect) return;
    live.current = clamp(((clientX - rect.left) / rect.width) * 100);
    setWidth(live.current);
  }

  const tabs: { id: PaneTab; label: string }[] = [
    { id: "file", label: "File" },
    { id: "study", label: "Study" },
  ];

  return (
    <div>
      <div role="tablist" aria-label="Material view" className="mb-3 grid grid-cols-2 gap-1 rounded-full bg-subtle p-1 xl:hidden">
        {tabs.map((t) => (
          <button
            key={t.id}
            id={`${id}-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`${id}-${t.id}`}
            onClick={() => onTabChange(t.id)}
            className={`rounded-full py-2 text-sm font-semibold ${tab === t.id ? "bg-card text-foreground shadow-sm" : "text-muted hover:text-foreground"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div
        ref={container}
        className={`xl:flex xl:h-[calc(100dvh-8rem)] xl:min-h-[34rem] xl:overflow-hidden xl:rounded-2xl xl:border xl:border-border ${dragging ? "select-none" : ""}`}
        style={{ "--left": `${width}%` } as React.CSSProperties}
      >
        <section
          id={`${id}-file`}
          aria-labelledby={`${id}-tab-file`}
          className={`${tab === "file" ? "flex" : "hidden"} h-[calc(100dvh-11rem)] min-h-[26rem] flex-col overflow-hidden rounded-2xl border border-border bg-card xl:flex xl:h-auto xl:w-[var(--left)] xl:min-w-0 xl:shrink-0 xl:rounded-none xl:border-0`}
        >
          {left}
        </section>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the file and study panes"
          aria-valuemin={MIN}
          aria-valuemax={MAX}
          aria-valuenow={Math.round(width)}
          tabIndex={0}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            live.current = width;
            setDragging(true);
          }}
          onPointerMove={(e) => dragging && moveTo(e.clientX)}
          onPointerUp={(e) => {
            e.currentTarget.releasePointerCapture(e.pointerId);
            setDragging(false);
            saveWidth(live.current);
          }}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 10 : 2;
            const next =
              e.key === "ArrowLeft" ? width - step : e.key === "ArrowRight" ? width + step : e.key === "Home" ? MIN : e.key === "End" ? MAX : null;
            if (next === null) return;
            e.preventDefault();
            setWidth(clamp(next));
            saveWidth(clamp(next));
          }}
          onDoubleClick={() => {
            setWidth(50);
            saveWidth(50);
          }}
          title="Drag to resize · double-click to reset"
          className="group relative hidden w-2 shrink-0 cursor-col-resize touch-none bg-border/40 outline-none hover:bg-border focus-visible:bg-foreground/20 xl:block"
        >
          <span
            aria-hidden="true"
            className={`absolute left-1/2 top-1/2 h-10 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full ${dragging ? "bg-foreground" : "bg-muted/60 group-hover:bg-foreground"}`}
          />
        </div>

        <section
          id={`${id}-study`}
          aria-labelledby={`${id}-tab-study`}
          className={`${tab === "study" ? "block" : "hidden"} min-w-0 xl:block xl:flex-1 xl:overflow-y-auto xl:bg-card`}
        >
          {right}
        </section>
      </div>
    </div>
  );
}
