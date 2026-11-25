"use client";

import { BaseEdge, EdgeLabelRenderer, useInternalNode, type Edge, type EdgeProps } from "@xyflow/react";
import { memo, useContext } from "react";
import { MapActionsContext } from "./MapNodes";

// ---------------------------------------------------------------------------
// Tapered branch curve (mind map and logic chart)
// ---------------------------------------------------------------------------

export type BranchEdgeData = { color: string; from: number; to: number };
export type BranchEdgeType = Edge<BranchEdgeData, "taper">;

/**
 * A smooth S-curve that starts `from` px thick at the parent and ends `to` px
 * thick at the child, drawn as a filled shape between two offset curves.
 */
export const TaperedEdge = memo(function TaperedEdge({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<BranchEdgeType>) {
  const { color = "#888", from = 3, to = 1.5 } = data ?? {};
  const mx = (sourceX + targetX) / 2;
  const a = from / 2;
  const b = to / 2;
  const d = [
    `M ${sourceX} ${sourceY - a}`,
    `C ${mx} ${sourceY - a}, ${mx} ${targetY - b}, ${targetX} ${targetY - b}`,
    `L ${targetX} ${targetY + b}`,
    `C ${mx} ${targetY + b}, ${mx} ${sourceY + a}, ${sourceX} ${sourceY + a}`,
    "Z",
  ].join(" ");
  return <path id={id} d={d} fill={color} stroke={color} strokeWidth={0.5} strokeLinejoin="round" className="mm-edge" />;
});

// ---------------------------------------------------------------------------
// Elbow lines (org chart and indented tree)
// ---------------------------------------------------------------------------

export type ElbowEdgeData = { color: string; width: number; mode: "org" | "tree" };
export type ElbowEdgeType = Edge<ElbowEdgeData, "elbow">;

export const ElbowEdge = memo(function ElbowEdge({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<ElbowEdgeType>) {
  const { color = "#888", width = 1.5, mode = "org" } = data ?? {};
  const r = 8;
  let d: string;
  if (mode === "org") {
    const midY = sourceY + Math.max(12, (targetY - sourceY) / 2);
    const dir = Math.sign(targetX - sourceX);
    const turn = Math.min(r, Math.abs(targetX - sourceX) / 2);
    d =
      dir === 0
        ? `M ${sourceX} ${sourceY} L ${targetX} ${targetY}`
        : `M ${sourceX} ${sourceY} L ${sourceX} ${midY - turn} Q ${sourceX} ${midY} ${sourceX + dir * turn} ${midY} L ${targetX - dir * turn} ${midY} Q ${targetX} ${midY} ${targetX} ${midY + turn} L ${targetX} ${targetY}`;
  } else {
    const turn = Math.min(r, Math.abs(targetY - sourceY), Math.abs(targetX - sourceX));
    d = `M ${sourceX} ${sourceY} L ${sourceX} ${targetY - turn} Q ${sourceX} ${targetY} ${sourceX + turn} ${targetY} L ${targetX} ${targetY}`;
  }
  return <BaseEdge id={id} path={d} style={{ stroke: color, strokeWidth: width, fill: "none" }} />;
});

// ---------------------------------------------------------------------------
// Relationship line: dashed curved arrow between any two topics, with a label
// ---------------------------------------------------------------------------

export type RelationEdgeData = { label: string; color: string };
export type RelationEdgeType = Edge<RelationEdgeData, "relation">;

type Box = { x: number; y: number; w: number; h: number };

/** Where the line from the box's centre towards `toward` leaves the box. */
function exitPoint(box: Box, toward: { x: number; y: number }) {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const sx = dx ? box.w / 2 / Math.abs(dx) : Infinity;
  const sy = dy ? box.h / 2 / Math.abs(dy) : Infinity;
  const s = Math.min(sx, sy);
  return { x: cx + dx * s, y: cy + dy * s };
}

export const RelationEdge = memo(function RelationEdge({ id, source, target, data, markerEnd, selected }: EdgeProps<RelationEdgeType>) {
  const actions = useContext(MapActionsContext)!;
  const a = useInternalNode(source);
  const b = useInternalNode(target);
  if (!a || !b) return null;
  const boxA = { x: a.internals.positionAbsolute.x, y: a.internals.positionAbsolute.y, w: a.measured.width ?? 0, h: a.measured.height ?? 0 };
  const boxB = { x: b.internals.positionAbsolute.x, y: b.internals.positionAbsolute.y, w: b.measured.width ?? 0, h: b.measured.height ?? 0 };
  const ca = { x: boxA.x + boxA.w / 2, y: boxA.y + boxA.h / 2 };
  const cb = { x: boxB.x + boxB.w / 2, y: boxB.y + boxB.h / 2 };
  const p1 = exitPoint(boxA, cb);
  const p2 = exitPoint(boxB, ca);
  // Bow the curve sideways, like XMind's relationship lines.
  const mx = (p1.x + p2.x) / 2;
  const my = (p1.y + p2.y) / 2;
  const len = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
  const bow = Math.min(90, len * 0.3);
  const nx = -(p2.y - p1.y) / len;
  const ny = (p2.x - p1.x) / len;
  const c = { x: mx + nx * bow, y: my + ny * bow };
  const path = `M ${p1.x} ${p1.y} Q ${c.x} ${c.y} ${p2.x} ${p2.y}`;
  const labelX = (p1.x + 2 * c.x + p2.x) / 4;
  const labelY = (p1.y + 2 * c.y + p2.y) / 4;
  const color = data?.color ?? "#888";
  const editing = actions.editingExtraId === id;

  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} style={{ stroke: color, strokeWidth: selected ? 2.5 : 1.6, strokeDasharray: "6 5", fill: "none" }} interactionWidth={16} />
      <EdgeLabelRenderer>
        <div
          className="nodrag nopan absolute"
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, pointerEvents: "all" }}
        >
          {editing ? (
            <input
              autoFocus
              defaultValue={data?.label ?? ""}
              aria-label="Relationship label"
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") actions.commitExtra(id, (e.target as HTMLInputElement).value);
                if (e.key === "Escape") actions.editExtra("");
              }}
              onBlur={(e) => actions.commitExtra(id, e.target.value)}
              className="w-36 rounded border border-field-border bg-field px-1.5 py-0.5 text-xs text-foreground"
            />
          ) : (
            <button
              type="button"
              onDoubleClick={() => actions.editExtra(id)}
              title="Double-click to edit the label"
              className={`rounded-full border px-2 py-0.5 text-xs font-medium ${selected ? "ring-2 ring-[var(--mm-text)]" : ""}`}
              style={{ borderColor: color, color: "var(--mm-text)", background: "var(--mm-canvas)" }}
            >
              {data?.label || "label"}
            </button>
          )}
        </div>
      </EdgeLabelRenderer>
    </>
  );
});

export const EDGE_TYPES = { taper: TaperedEdge, elbow: ElbowEdge, relation: RelationEdge };
