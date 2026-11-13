"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { isFilePaneCollapsed, setFilePaneCollapsed } from "@/lib/layout-prefs";
import { useAltKey, useFilePaneCollapsed, useModKey } from "@/lib/use-layout";
import { Kbd, Tooltip } from "./SidebarToggle";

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

/** The file pane's id (one material page at a time), for the toggles' aria-controls. */
export const FILE_PANE_ID = "material-file-pane";
const WIDE = "(min-width: 80rem)";

/**
 * Two panes side by side on wide screens, with a draggable (and keyboard
 * resizable) divider whose position is remembered. The file pane (left) can be
 * collapsed to a slim strip (FilePaneToggle, or Ctrl+Alt+B / ⌘⌥B) so the study
 * tools take the full width; it stays mounted, so its PDF isn't reloaded. On
 * narrower screens the panes are two tabs (no collapsing). Both panes stay
 * mounted, so switching keeps their state.
 */
export default function SplitPanes({
  left,
  right,
  tab,
  onTabChange,
  leftLabel,
}: {
  left: ReactNode;
  right: ReactNode;
  tab: PaneTab;
  onTabChange: (tab: PaneTab) => void;
  /** Shown down the collapsed file pane's strip (the file name). */
  leftLabel: string;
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

  // Ctrl+Alt+B / ⌘⌥B hides or shows the file pane (wide screens only; phones use the tabs).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "KeyB" || !(e.ctrlKey || e.metaKey) || !e.altKey || e.shiftKey) return;
      if (!window.matchMedia(WIDE).matches) return;
      e.preventDefault();
      setFilePaneCollapsed(!isFilePaneCollapsed());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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
        className={`xl:flex xl:h-[calc(100dvh-8rem)] xl:min-h-[34rem] xl:overflow-hidden xl:rounded-2xl xl:border xl:border-border ${dragging ? "split-dragging select-none" : ""}`}
        style={{ "--left": `${width}%` } as React.CSSProperties}
      >
        <section
          id={`${id}-file`}
          aria-labelledby={`${id}-tab-file`}
          className={`file-pane ${tab === "file" ? "flex" : "hidden"} h-[calc(100dvh-11rem)] min-h-[26rem] flex-col overflow-hidden rounded-2xl border border-border bg-card xl:flex xl:h-auto xl:w-[var(--left)] xl:min-w-0 xl:shrink-0 xl:rounded-none xl:border-0`}
        >
          {/* Collapsed (wide screens): a slim strip to bring the file back. */}
          <FilePaneStrip label={leftLabel} />
          <div id={FILE_PANE_ID} className="file-pane-content flex min-h-0 flex-1 flex-col">
            {left}
          </div>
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
          className="pane-divider group relative hidden w-2 shrink-0 cursor-col-resize touch-none bg-border/40 outline-none hover:bg-border focus-visible:bg-foreground/20 xl:block"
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

/** A "panel left with a document" icon (different from the main sidebar's). */
function FilePaneIcon({ collapsed }: { collapsed: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[1.15rem] w-[1.15rem]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M11 4.5v15" />
      <path d="M5.8 8.5h2.6M5.8 11.5h2.6M5.8 14.5h1.6" />
      <path d={collapsed ? "m14.5 10 2 2-2 2" : "m17 10-2 2 2 2"} />
    </svg>
  );
}

/**
 * Hides or shows the file pane (wide screens only). Placed at the top of the
 * file pane; the collapsed strip has the same button.
 */
export function FilePaneToggle() {
  const collapsed = useFilePaneCollapsed();
  const mod = useModKey();
  const alt = useAltKey();
  const label = collapsed ? "Show file" : "Hide file";
  return (
    <span className="group relative hidden shrink-0 xl:inline-flex">
      <button
        type="button"
        onClick={() => {
          setFilePaneCollapsed(!collapsed);
          // This button is hidden now; keep keyboard focus on the one that took its place.
          requestAnimationFrame(() =>
            [...document.querySelectorAll<HTMLButtonElement>(`button[aria-controls="${FILE_PANE_ID}"]`)]
              .find((b) => b.offsetParent !== null)
              ?.focus({ preventScroll: true }),
          );
        }}
        aria-label={label}
        aria-expanded={!collapsed}
        aria-controls={FILE_PANE_ID}
        aria-keyshortcuts="Control+Alt+B Meta+Alt+B"
        className="grid h-8 w-8 place-items-center rounded-lg text-muted outline-none hover:bg-subtle hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground"
      >
        <FilePaneIcon collapsed={collapsed} />
      </button>
      <Tooltip side={collapsed ? "right" : "bottom"}>
        {label} <Kbd>{mod}</Kbd>
        <Kbd>{alt}</Kbd>
        <Kbd>B</Kbd>
      </Tooltip>
    </span>
  );
}

function FilePaneStrip({ label }: { label: string }) {
  return (
    <div className="file-pane-strip hidden h-full flex-col items-center gap-3 py-2">
      <FilePaneToggle />
      <p
        title={label}
        className="min-h-0 flex-1 truncate text-xs font-medium text-muted [writing-mode:vertical-rl]"
      >
        {label}
      </p>
    </div>
  );
}
