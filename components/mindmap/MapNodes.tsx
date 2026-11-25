"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { createContext, Fragment, memo, useContext, useEffect, useRef, useState } from "react";
import type { Level, Placed } from "@/lib/mindmap/layout";
import { LEVEL_STYLE } from "@/lib/mindmap/layout";
import type { Marker } from "@/lib/mindmap/model";

// ---------------------------------------------------------------------------
// Shared callbacks (kept out of node data so nodes don't re-render needlessly)
// ---------------------------------------------------------------------------

export interface MapActions {
  editingId: string | null;
  toggle(id: string): void;
  commitRename(id: string, label: string): void;
  cancelEdit(): void;
  showNote(id: string | null, pinned?: boolean): void;
  editExtra(id: string): void;
  editingExtraId: string | null;
  commitExtra(id: string, label: string): void;
}

export const MapActionsContext = createContext<MapActions | null>(null);
const useActions = () => useContext(MapActionsContext)!;

// ---------------------------------------------------------------------------
// Connection points: invisible handles where connectors attach
// ---------------------------------------------------------------------------

const SPOTS: { id: string; position: Position; style: React.CSSProperties }[] = [
  { id: "l", position: Position.Left, style: { left: 0, top: "50%" } },
  { id: "r", position: Position.Right, style: { right: 0, top: "50%" } },
  { id: "t", position: Position.Top, style: { top: 0, left: "50%" } },
  { id: "b", position: Position.Bottom, style: { bottom: 0, left: "50%" } },
  // Ends of a subtopic's underline.
  { id: "bl", position: Position.Left, style: { left: 0, bottom: 0, top: "auto" } },
  { id: "br", position: Position.Right, style: { right: 0, bottom: 0, top: "auto" } },
  // Indented tree: lines drop from just inside the left edge.
  { id: "ind", position: Position.Bottom, style: { left: 14, bottom: 0 } },
];

function Spots() {
  return (
    <>
      {/* No wrapper element: handles are absolutely positioned, so they don't take up room in the label row. */}
      {SPOTS.map((s) => (
        <Fragment key={s.id}>
          <Handle type="source" id={s.id} position={s.position} style={s.style} className="mm-handle" isConnectable={false} />
          <Handle type="target" id={s.id} position={s.position} style={s.style} className="mm-handle" isConnectable={false} />
        </Fragment>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Markers
// ---------------------------------------------------------------------------

export const MARKER_INFO: Record<Marker, { label: string; symbol: string; bg: string }> = {
  important: { label: "Important", symbol: "!", bg: "#dc2626" },
  question: { label: "Question", symbol: "?", bg: "#2563eb" },
  idea: { label: "Idea", symbol: "✦", bg: "#b45309" },
  example: { label: "Example", symbol: "e.g.", bg: "#15803d" },
  warning: { label: "Warning", symbol: "⚠", bg: "#c2410c" },
};

export function MarkerBadge({ marker }: { marker: Marker }) {
  const m = MARKER_INFO[marker];
  return (
    <span
      role="img"
      aria-label={m.label}
      title={m.label}
      className="mm-badge grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full px-1 text-[10px] font-bold leading-none text-white"
      style={{ background: m.bg }}
    >
      {m.symbol}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Topic node
// ---------------------------------------------------------------------------

export type TopicNodeData = {
  label: string;
  note?: string;
  marker?: Marker;
  level: Level;
  side: Placed["side"];
  w: number;
  h: number;
  /** Box fill (central, main) and its text colour. */
  fill: string;
  textColor: string;
  /** Branch line colour (underline, connectors). */
  line: string;
  childCount: number;
  collapsed: boolean;
  match: boolean;
  dimmed: boolean;
};

export type TopicNodeType = Node<TopicNodeData, "topic">;

export const TopicNode = memo(function TopicNode({ id, data, selected }: NodeProps<TopicNodeType>) {
  const actions = useActions();
  const style = LEVEL_STYLE[data.level];
  const editing = actions.editingId === id;
  const isSub = data.level === "sub";
  const box: React.CSSProperties = {
    width: data.w,
    minHeight: data.h,
    padding: `${style.padY}px ${style.padX}px`,
    fontSize: style.size,
    fontWeight: style.weight,
    lineHeight: `${style.lineHeight}px`,
    ...(isSub
      ? { color: data.textColor, borderBottom: `2px solid ${data.line}`, borderRadius: 0 }
      : { background: data.fill, color: data.textColor, borderRadius: data.level === "central" ? 14 : 10 }),
  };

  return (
    <div
      className={`mm-topic group relative flex items-center gap-1.5 ${data.side === "left" ? "flex-row-reverse text-right" : ""} ${
        selected ? "mm-selected" : ""
      } ${data.match ? "mm-match" : ""} ${data.dimmed ? "opacity-35" : ""}`}
      style={box}
      data-level={data.level}
    >
      <Spots />
      {data.marker && <MarkerBadge marker={data.marker} />}
      {editing ? (
        <RenameInput label={data.label} onDone={(v) => (v === null ? actions.cancelEdit() : actions.commitRename(id, v))} />
      ) : (
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere] [word-break:normal]" style={{ hyphens: "none" }}>{data.label}</span>
      )}
      {data.note && (
        <button
          type="button"
          aria-label={`Note: ${data.note}`}
          title="Show note"
          onClick={(e) => {
            e.stopPropagation();
            actions.showNote(id, true);
          }}
          onMouseEnter={() => actions.showNote(id)}
          onMouseLeave={() => actions.showNote(null)}
          className="nodrag grid h-4 w-4 shrink-0 place-items-center rounded opacity-70 hover:opacity-100"
        >
          <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
            <path d="M3 4h10M3 8h10M3 12h6" />
          </svg>
        </button>
      )}
      {data.childCount > 0 && <CollapseKnob id={id} data={data} />}
    </div>
  );
});

function CollapseKnob({ id, data }: { id: string; data: TopicNodeData }) {
  const actions = useActions();
  const isSub = data.level === "sub";
  // Outside the topic, on the side its children grow from.
  const place: React.CSSProperties =
    data.side === "down"
      ? { left: "50%", bottom: -11, transform: "translateX(-50%)" }
      : data.side === "tree"
        ? { left: -24, top: "50%", transform: "translateY(-50%)" }
        : data.side === "left"
          ? { left: -11, ...(isSub ? { bottom: -10 } : { top: "50%", transform: "translateY(-50%)" }) }
          : { right: -11, ...(isSub ? { bottom: -10 } : { top: "50%", transform: "translateY(-50%)" }) };
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        actions.toggle(id);
      }}
      aria-label={data.collapsed ? `Expand (${data.childCount} hidden)` : "Collapse"}
      aria-expanded={!data.collapsed}
      className={`mm-knob nodrag absolute z-10 grid h-[20px] min-w-[20px] place-items-center rounded-full border-2 bg-[var(--mm-canvas)] px-1 text-[10px] font-bold leading-none ${
        data.collapsed ? "" : "mm-knob-open"
      }`}
      style={{ ...place, borderColor: data.line, color: "var(--mm-text)" }}
    >
      {data.collapsed ? data.childCount : "−"}
    </button>
  );
}

function RenameInput({ label, onDone }: { label: string; onDone: (value: string | null) => void }) {
  const [value, setValue] = useState(label);
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };
  return (
    <input
      ref={ref}
      value={value}
      aria-label="Topic name"
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(value);
        if (e.key === "Escape") finish(null);
      }}
      onBlur={() => finish(value)}
      className="nodrag min-w-0 flex-1 rounded bg-field/90 px-1 text-foreground outline-none ring-2 ring-foreground/40"
      style={{ font: "inherit" }}
    />
  );
}

// ---------------------------------------------------------------------------
// Summary bracket and boundary (decorations around runs of sibling topics)
// ---------------------------------------------------------------------------

export type SummaryNodeData = { label: string; color: string; textColor: string; orientation: "right" | "left" | "down"; span: number };
export type SummaryNodeType = Node<SummaryNodeData, "summary">;

export const BRACE = 16;

export const SummaryNode = memo(function SummaryNode({ id, data, selected }: NodeProps<SummaryNodeType>) {
  const actions = useActions();
  const editing = actions.editingExtraId === id;
  const { span, orientation } = data;
  const vertical = orientation !== "down";
  // A curly brace drawn along the span.
  const s = span;
  const d = vertical
    ? `M2 0 Q${BRACE / 2} 0 ${BRACE / 2} ${Math.min(10, s / 4)} L${BRACE / 2} ${s / 2 - 8} Q${BRACE / 2} ${s / 2} ${BRACE - 2} ${s / 2} Q${BRACE / 2} ${s / 2} ${BRACE / 2} ${s / 2 + 8} L${BRACE / 2} ${s - Math.min(10, s / 4)} Q${BRACE / 2} ${s} 2 ${s}`
    : `M0 2 Q0 ${BRACE / 2} ${Math.min(10, s / 4)} ${BRACE / 2} L${s / 2 - 8} ${BRACE / 2} Q${s / 2} ${BRACE / 2} ${s / 2} ${BRACE - 2} Q${s / 2} ${BRACE / 2} ${s / 2 + 8} ${BRACE / 2} L${s - Math.min(10, s / 4)} ${BRACE / 2} Q${s} ${BRACE / 2} ${s} 2`;
  const label = editing ? (
    <RenameInput label={data.label} onDone={(v) => (v === null ? actions.editExtra("") : actions.commitExtra(id, v))} />
  ) : (
    <span
      className={`mm-summary-label whitespace-nowrap rounded-md border-2 px-2 py-0.5 text-[13px] font-semibold ${selected ? "mm-selected" : ""}`}
      style={{ borderColor: data.color, color: "var(--mm-text)", background: "var(--mm-canvas)" }}
      onDoubleClick={() => actions.editExtra(id)}
      title="Double-click to edit"
    >
      {data.label}
    </span>
  );
  return (
    <div className={`flex items-center gap-1.5 ${orientation === "left" ? "flex-row-reverse" : ""} ${vertical ? "" : "flex-col"}`} style={vertical ? { height: span } : { width: span }}>
      <svg
        aria-hidden="true"
        width={vertical ? BRACE : span}
        height={vertical ? span : BRACE}
        className="shrink-0 overflow-visible"
        style={orientation === "left" ? { transform: "scaleX(-1)" } : undefined}
      >
        <path d={d} fill="none" stroke={data.color} strokeWidth={2} strokeLinecap="round" />
      </svg>
      {label}
    </div>
  );
});

export type BoundaryNodeData = { w: number; h: number; color: string; selectedBoundary: boolean };
export type BoundaryNodeType = Node<BoundaryNodeData, "boundary">;

export const BoundaryNode = memo(function BoundaryNode({ data }: NodeProps<BoundaryNodeType>) {
  return (
    <div
      aria-hidden="true"
      className="rounded-2xl"
      style={{
        width: data.w,
        height: data.h,
        border: `2px dashed ${data.color}`,
        background: `color-mix(in srgb, ${data.color} ${data.selectedBoundary ? 16 : 9}%, transparent)`,
      }}
    />
  );
});

export const NODE_TYPES = { topic: TopicNode, summary: SummaryNode, boundary: BoundaryNode };
