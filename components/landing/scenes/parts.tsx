import type { Timeline } from "./timeline-core";

/** Text that appears left to right, as if typed: a cover over it shrinks away. */
export function Typed({ t, at, ms = 700, cover = "var(--card)", children }: { t: Timeline; at: number; ms?: number; cover?: string; children: React.ReactNode }) {
  return (
    <span className="relative inline-block max-w-full">
      {children}
      <span className="sc-cover" style={{ ...t.play(["sc-uncover", at, ms, "linear"]), ["--sc-cover" as string]: cover }} />
    </span>
  );
}

/** One label replaced by another at a moment (they cross-fade in the same spot). */
export function Swap({ t, at, from, to, className = "" }: { t: Timeline; at: number; from: React.ReactNode; to: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-grid ${className}`}>
      <span className="[grid-area:1/1]" style={t.play(["sc-out", at, 220])}>
        {from}
      </span>
      <span className="[grid-area:1/1]" style={t.play(["sc-in", at, 260])}>
        {to}
      </span>
    </span>
  );
}

/** A ring around the parent (it needs position: relative and a border radius to follow). */
export function Ring({ t, at, until }: { t: Timeline; at: number; until?: number }) {
  return <span className="sc-ring" style={until ? t.play(["sc-in", at, 250], ["sc-out", until, 300]) : t.play(["sc-in", at, 250])} />;
}

export function CheckMark() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

/** A small line icon at the size of the text around it. */
export function Glyph({ d, className = "" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`sc-icon ${className}`} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export const GLYPH = {
  search: "M16 16l4 4M11 17.5a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13z",
  file: "M6.5 3.5h7l4 4v12a1 1 0 0 1-1 1h-10a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1zM13.5 3.5v4h4",
  folder: "M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z",
  upload: "M12 15V4m0 0-4 4m4-4 4 4M4.5 15v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3",
  bookmark: "M6.5 3.5h11a1 1 0 0 1 1 1V21l-6.5-4.2L5.5 21V4.5a1 1 0 0 1 1-1z",
  send: "M4.5 12h13m0 0-5-5m5 5-5 5",
  flag: "M5.5 20.5v-16m0 0h11l-2 4 2 4h-11",
  lock: "M7 10.5V8a5 5 0 0 1 10 0v2.5M5.5 10.5h13v10h-13z",
  globe: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5z",
  chevron: "m6 9 6 6 6-6",
  download: "M12 4v11m0 0-4-4m4 4 4-4M4.5 19.5h15",
};
