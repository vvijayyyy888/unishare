"use client";

import "@xyflow/react/dist/style.css";
import {
  MarkerType,
  MiniMap,
  NodeToolbar,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeChange,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { boundsOf, layoutMap, measureText, type Placed } from "@/lib/mindmap/layout";
import * as M from "@/lib/mindmap/model";
import { loadSavedMap, saveMap } from "@/lib/mindmap/saved";
import { branchColor, lineColor, textOn, THEMES, themeById } from "@/lib/mindmap/themes";
import type { MindMapNode } from "@/lib/types";
import { useAuth } from "../AuthProvider";
import { EDGE_TYPES } from "./MapEdges";
import { BRACE, MapActionsContext, NODE_TYPES, type MapActions } from "./MapNodes";
import MapOutline from "./MapOutline";
import type { ExportFormat } from "./exportMap";

export interface MindMapEditorProps {
  root: MindMapNode;
  materialId: string;
  title: string;
  onAskTutor?: (text: string) => void;
}

export default function MindMapEditor(props: MindMapEditorProps) {
  return (
    <ReactFlowProvider>
      <Editor {...props} />
    </ReactFlowProvider>
  );
}

const LAYOUTS: { id: M.LayoutKind; label: string }[] = [
  { id: "logic", label: "Logic chart" },
  { id: "mindmap", label: "Mind map" },
  { id: "org", label: "Org chart" },
  { id: "tree", label: "Tree" },
];

// ---------------------------------------------------------------------------
// Dark mode (the app toggles a "dark" class on <html>)
// ---------------------------------------------------------------------------

function subscribeDark(cb: () => void) {
  const observer = new MutationObserver(cb);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}
const useDark = () => useSyncExternalStore(subscribeDark, () => document.documentElement.classList.contains("dark"), () => false);

// ---------------------------------------------------------------------------
// Smooth movement between layouts
// ---------------------------------------------------------------------------

type Point = { x: number; y: number };

function useTween(targets: Map<string, Point>, parents: Map<string, string | undefined>, duration = 360): Map<string, Point> {
  const [current, setCurrent] = useState(targets);
  const currentRef = useRef(targets);
  useEffect(() => {
    const from = currentRef.current;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = reduce ? 1 : Math.min(1, (now - start) / duration);
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const next = new Map<string, Point>();
      for (const [id, p] of targets) {
        // New topics grow out of their parent.
        const f = from.get(id) ?? from.get(parents.get(id) ?? "") ?? p;
        next.set(id, { x: f.x + (p.x - f.x) * e, y: f.y + (p.y - f.y) * e });
      }
      currentRef.current = next;
      setCurrent(next);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [targets, parents, duration]);
  return current;
}

// ---------------------------------------------------------------------------
// The editor
// ---------------------------------------------------------------------------

function Editor({ root, materialId, title, onAskTutor }: MindMapEditorProps) {
  const { auth } = useAuth();
  const userId = auth.status === "signedIn" ? auth.user.id : null;
  const rf = useReactFlow();
  const dark = useDark();
  const container = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  const [history, setHistory] = useState(() => M.historyOf(M.fromAiTree(root)));
  const doc = history.present;
  const apply = useCallback((next: M.MindMapDoc | null | undefined) => {
    if (next) setHistory((h) => M.commit(h, next));
  }, []);

  const [selected, setSelected] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingExtraId, setEditingExtraId] = useState<string | null>(null);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [pinnedNote, setPinnedNote] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [matchIndex, setMatchIndex] = useState(0);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [outline, setOutline] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [savedDoc, setSavedDoc] = useState<M.MindMapDoc | null>(null);
  const [saving, setSaving] = useState(false);

  // A saved (edited) map replaces the AI version.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    loadSavedMap(materialId, userId).then((saved) => {
      if (!saved || cancelled) return;
      setHistory(M.historyOf(saved.doc));
      setSavedDoc(saved.doc);
      setStatus(`Showing your saved map (saved ${new Date(saved.updatedAt).toLocaleString()}).`);
    });
    return () => {
      cancelled = true;
    };
  }, [materialId, userId]);

  const theme = themeById(doc.theme);
  const palette = dark ? theme.dark : theme.light;

  // ---- Layout ----
  const visibleRoot = (focusId && M.findTopic(doc.root, focusId)) || doc.root;
  const branchIndex = useMemo(() => {
    const map = new Map<string, number>();
    doc.root.children.forEach((b, i) => M.subtreeIds(b).forEach((id) => map.set(id, i)));
    return map;
  }, [doc.root]);
  const layout = useMemo(() => layoutMap(visibleRoot, doc.layout), [visibleRoot, doc.layout]);
  const parents = useMemo(() => new Map([...layout.placed.values()].map((p) => [p.id, p.parentId])), [layout]);
  const targets = useMemo(() => {
    const map = new Map<string, Point>();
    for (const p of layout.placed.values()) map.set(p.id, doc.manual[p.id] ?? { x: p.x, y: p.y });
    return map;
  }, [layout, doc.manual]);
  const animated = useTween(targets, parents);
  const posOf = useCallback(
    (id: string): Point | undefined => (drag?.id === id ? drag : animated.get(id) ?? targets.get(id)),
    [drag, animated, targets],
  );
  const boxOf = useCallback(
    (id: string) => {
      const p = layout.placed.get(id);
      const pos = posOf(id);
      return p && pos ? { x: pos.x, y: pos.y, w: p.w, h: p.h } : null;
    },
    [layout, posOf],
  );

  const colorsFor = (id: string, level: Placed["level"]) => {
    const branch = branchIndex.get(id) ?? 0;
    if (level === "central") return { fill: palette.central.fill, text: palette.central.text, line: lineColor(palette, branch) };
    if (level === "main") {
      const fill = branchColor(palette, branch);
      return { fill, text: textOn(fill), line: lineColor(palette, branch) };
    }
    return { fill: "transparent", text: palette.text, line: lineColor(palette, branch) };
  };

  // ---- Search ----
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return M.allTopics(doc.root)
      .filter((t) => t.label.toLowerCase().includes(q) || t.note?.toLowerCase().includes(q))
      .map((t) => t.id);
  }, [query, doc.root]);
  const matchSet = useMemo(() => new Set(matches), [matches]);

  const zoomTo = useCallback(
    (ids: string[]) => {
      // Let the layout settle (and any revealed topics appear) first.
      setTimeout(() => {
        const nodes = ids.map((id) => rf.getNode(id)).filter((n): n is Node => !!n);
        if (nodes.length) void rf.fitView({ nodes, duration: 450, maxZoom: 1.2, padding: 0.3 });
      }, 420);
    },
    [rf],
  );

  function runSearch(next: number) {
    if (!matches.length) return;
    const i = ((next % matches.length) + matches.length) % matches.length;
    setMatchIndex(i);
    // Open whatever hides the matches (not an undoable edit).
    setHistory((h) => ({ ...h, present: M.revealTopics(h.present, matches) }));
    if (focusId && !M.subtreeIds(M.findTopic(doc.root, focusId)!).includes(matches[i])) setFocusId(null);
    setSelected([matches[i]]);
    zoomTo(i === 0 && next === 0 ? matches : [matches[i]]);
  }

  // ---- Nodes and edges for React Flow ----
  const nodes = useMemo(() => {
    const list: Node[] = [];
    for (const p of layout.placed.values()) {
      const t = M.findTopic(visibleRoot, p.id)!;
      const c = colorsFor(p.id, p.level);
      list.push({
        id: p.id,
        type: "topic",
        position: posOf(p.id) ?? { x: p.x, y: p.y },
        width: p.w,
        height: p.h,
        zIndex: 2,
        selected: selected.includes(p.id),
        data: {
          label: t.label,
          note: t.note,
          marker: t.marker,
          level: p.level,
          side: p.side,
          w: p.w,
          h: p.h,
          fill: c.fill,
          textColor: c.text,
          line: c.line,
          childCount: p.childCount,
          collapsed: p.collapsed,
          match: matchSet.has(p.id),
          dimmed: matches.length > 0 && !matchSet.has(p.id),
        },
      });
    }
    // Run of sibling topics (with their visible subtopics) → bounding box.
    const rangeBox = (parentId: string, fromId: string, toId: string) => {
      const parent = M.findTopic(visibleRoot, parentId);
      if (!parent || parent.collapsed) return null;
      const ids = parent.children.map((c) => c.id);
      const run = parent.children.slice(ids.indexOf(fromId), ids.indexOf(toId) + 1);
      const boxes = run.flatMap((c) => M.subtreeIds(c)).map(boxOf).filter((b): b is NonNullable<typeof b> => !!b);
      return boxes.length ? { box: boundsOf(boxes), side: layout.placed.get(run[0].id)?.side ?? "right", branch: branchIndex.get(run[0].id) ?? 0 } : null;
    };
    for (const b of doc.boundaries) {
      const r = rangeBox(b.parentId, b.fromId, b.toId);
      if (!r) continue;
      const pad = 10;
      list.push({
        id: b.id,
        type: "boundary",
        position: { x: r.box.x - pad, y: r.box.y - pad },
        width: r.box.w + pad * 2,
        height: r.box.h + pad * 2,
        zIndex: 0,
        draggable: false,
        selected: selected.includes(b.id),
        data: { w: r.box.w + pad * 2, h: r.box.h + pad * 2, color: lineColor(palette, r.branch), selectedBoundary: selected.includes(b.id) },
      });
    }
    for (const s of doc.summaries) {
      const r = rangeBox(s.parentId, s.fromId, s.toId);
      if (!r) continue;
      const orientation = r.side === "left" ? "left" : r.side === "down" ? "down" : "right";
      const labelW = measureText(s.label, "sub") + 26;
      const gap = 12;
      const node: Node = {
        id: s.id,
        type: "summary",
        zIndex: 1,
        draggable: false,
        selected: selected.includes(s.id),
        position:
          orientation === "right"
            ? { x: r.box.x + r.box.w + gap, y: r.box.y }
            : orientation === "left"
              ? { x: r.box.x - gap - BRACE - 6 - labelW, y: r.box.y }
              : { x: r.box.x, y: r.box.y + r.box.h + gap },
        width: orientation === "down" ? r.box.w : BRACE + 6 + labelW,
        height: orientation === "down" ? BRACE + 30 : r.box.h,
        data: { label: s.label, color: lineColor(palette, r.branch), textColor: palette.text, orientation, span: orientation === "down" ? r.box.w : r.box.h },
      };
      list.push(node);
    }
    return list;
    // colorsFor depends only on palette and branchIndex, which are listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, visibleRoot, posOf, boxOf, selected, matchSet, matches.length, doc.boundaries, doc.summaries, palette, branchIndex]);

  const edges = useMemo(() => {
    const list: Edge[] = [];
    const kind = doc.layout;
    for (const link of layout.links) {
      const parent = layout.placed.get(link.source)!;
      const child = layout.placed.get(link.target)!;
      const color = lineColor(palette, branchIndex.get(child.id) ?? 0);
      if (kind === "org" || kind === "tree") {
        list.push({
          id: link.id,
          source: link.source,
          target: link.target,
          sourceHandle: kind === "org" ? "b" : "ind",
          targetHandle: kind === "org" ? "t" : "l",
          type: "elbow",
          data: { color, width: parent.depth === 0 ? 2.5 : 1.6, mode: kind },
          selectable: false,
        });
        continue;
      }
      const left = child.side === "left";
      const sourceHandle = parent.level === "sub" ? (left ? "bl" : "br") : left ? "l" : "r";
      const targetHandle = child.level === "sub" ? (left ? "br" : "bl") : left ? "r" : "l";
      const [from, to] = parent.depth === 0 ? [8, 3] : parent.depth === 1 ? [3, 1.8] : [1.8, 1.3];
      list.push({ id: link.id, source: link.source, target: link.target, sourceHandle, targetHandle, type: "taper", data: { color, from, to }, selectable: false });
    }
    for (const r of doc.relationships) {
      if (!layout.placed.has(r.fromId) || !layout.placed.has(r.toId)) continue;
      list.push({
        id: r.id,
        source: r.fromId,
        target: r.toId,
        type: "relation",
        selected: selected.includes(r.id),
        zIndex: 3,
        markerEnd: { type: MarkerType.ArrowClosed, color: palette.muted, width: 18, height: 18 },
        data: { label: r.label, color: palette.muted },
      });
    }
    return list;
  }, [layout, doc.layout, doc.relationships, palette, branchIndex, selected]);

  // ---- Changes coming from React Flow (dragging) ----
  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      for (const c of changes) {
        if (c.type !== "position" || !c.position || !layout.placed.has(c.id)) continue;
        if (c.dragging) setDrag({ id: c.id, ...c.position });
      }
    },
    [layout],
  );
  const onNodeDragStop = useCallback(
    (_: unknown, node: Node) => {
      if (!layout.placed.has(node.id)) return;
      apply(M.moveManually(doc, node.id, Math.round(node.position.x), Math.round(node.position.y)));
      setDrag(null);
    },
    [apply, doc, layout],
  );

  // Fit the map after switching layout or focus.
  useEffect(() => {
    const t = setTimeout(() => void rf.fitView({ duration: 450, padding: 0.15 }), 420);
    return () => clearTimeout(t);
  }, [doc.layout, focusId, rf, outline, fullscreen]);

  // ---- Actions ----
  const single = selected.length === 1 && layout.placed.has(selected[0]) ? selected[0] : null;
  const selectedTopics = selected.filter((id) => layout.placed.has(id));
  const selectedExtra = selected.length === 1 && !single ? selected[0] : null;

  const addChildTo = (id: string) => {
    const r = M.addChild(doc, id);
    apply(r.doc);
    setSelected([r.id]);
    setEditingId(r.id);
  };
  const addSiblingTo = (id: string) => {
    const r = M.addSibling(doc, id);
    if (!r) return addChildTo(id);
    apply(r.doc);
    setSelected([r.id]);
    setEditingId(r.id);
  };
  const removeSelected = () => {
    if (selectedExtra) {
      apply(M.removeExtra(doc, selectedExtra));
      setSelected([]);
      return;
    }
    let next = doc;
    let parent: string | undefined;
    for (const id of selectedTopics) {
      if (id === doc.root.id) continue;
      parent ??= M.parentOf(next.root, id)?.id;
      next = M.removeTopic(next, id);
    }
    apply(next);
    setSelected(parent && M.findTopic(next.root, parent) ? [parent] : []);
  };

  const actions: MapActions = {
    editingId,
    editingExtraId,
    toggle: (id) => apply(M.toggleCollapsed(doc, id)),
    commitRename: (id, label) => {
      setEditingId(null);
      apply(M.rename(doc, id, label));
      container.current?.focus();
    },
    cancelEdit: () => {
      setEditingId(null);
      container.current?.focus();
    },
    showNote: (id, pinned) => {
      if (pinned) {
        setNoteId(id);
        setPinnedNote(true);
      } else if (!pinnedNote) setNoteId(id);
    },
    editExtra: (id) => setEditingExtraId(id || null),
    commitExtra: (id, label) => {
      setEditingExtraId(null);
      apply(doc.summaries.some((s) => s.id === id) ? M.relabelSummary(doc, id, label) : M.relabelRelationship(doc, id, label));
    },
  };

  /** The nearest visible topic in a direction from the selected one (arrow keys). */
  function neighbour(id: string, key: string) {
    const from = boxOf(id);
    if (!from) return null;
    const cx = from.x + from.w / 2;
    const cy = from.y + from.h / 2;
    let best: { id: string; score: number } | null = null;
    for (const p of layout.placed.values()) {
      if (p.id === id) continue;
      const b = boxOf(p.id)!;
      const dx = b.x + b.w / 2 - cx;
      const dy = b.y + b.h / 2 - cy;
      const along = key === "ArrowRight" ? dx : key === "ArrowLeft" ? -dx : key === "ArrowDown" ? dy : -dy;
      const across = key === "ArrowRight" || key === "ArrowLeft" ? Math.abs(dy) : Math.abs(dx);
      if (along <= 4) continue;
      const score = along + across * 2.5;
      if (!best || score < best.score) best = { id: p.id, score };
    }
    return best?.id ?? null;
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (editingId || editingExtraId || (e.target as HTMLElement).tagName === "INPUT") return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      setHistory((h) => (e.shiftKey ? M.redo(h) : M.undo(h)));
      return;
    }
    if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      setHistory(M.redo);
      return;
    }
    if (mod && e.key.toLowerCase() === "f") {
      e.preventDefault();
      searchInput.current?.focus();
      return;
    }
    if (e.key === "Escape") {
      if (focusId) setFocusId(null);
      setSelected([]);
      setNoteId(null);
      setPinnedNote(false);
      return;
    }
    if ((e.key === "Delete" || e.key === "Backspace") && selected.length) {
      e.preventDefault();
      removeSelected();
      return;
    }
    if (!single) {
      if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        setSelected([visibleRoot.id]);
      }
      return;
    }
    if ((e.key === "Enter" && !e.shiftKey) || e.key === "F2") {
      e.preventDefault();
      setEditingId(single);
    } else if (e.key === "Enter" && e.shiftKey) {
      e.preventDefault();
      addSiblingTo(single);
    } else if (e.key === "Tab") {
      e.preventDefault();
      addChildTo(single);
    } else if (e.key === " ") {
      e.preventDefault();
      if (M.findTopic(doc.root, single)?.children.length) apply(M.toggleCollapsed(doc, single));
    } else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      const next = neighbour(single, e.key);
      if (next) setSelected([next]);
    }
  }

  async function doExport(format: ExportFormat) {
    setStatus(`Preparing ${format.toUpperCase()}…`);
    try {
      const { exportMap } = await import("./exportMap");
      await exportMap(format, rf.getNodes(), container.current!, palette.canvas, `${title} - mind map`);
      setStatus(`${format.toUpperCase()} downloaded.`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "The export failed.");
    }
  }

  async function save() {
    if (!userId) {
      setStatus("Log in to save your map.");
      return;
    }
    setSaving(true);
    try {
      const at = await saveMap(materialId, userId, doc);
      setSavedDoc(doc);
      setStatus(`Saved at ${new Date(at).toLocaleTimeString()}.`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Couldn't save the map.");
    } finally {
      setSaving(false);
    }
  }

  const focusPath = focusId ? M.pathTo(doc.root, focusId) : [];
  const singleTopic = single ? M.findTopic(doc.root, single) : undefined;
  const noteTopic = noteId ? M.findTopic(doc.root, noteId) : undefined;
  const unsaved = savedDoc !== doc && history.past.length > 0;
  const siblingRun = selectedTopics.length >= 2 && M.siblingRange(doc, selectedTopics);
  const boundaryOk = selectedTopics.length >= 1 && M.siblingRange(doc, selectedTopics) && !selectedTopics.includes(doc.root.id);

  return (
    <MapActionsContext.Provider value={actions}>
      <div
        className={`mm-root flex flex-col overflow-hidden border border-border ${fullscreen ? "fixed inset-0 z-50 rounded-none" : "h-[min(78vh,720px)] min-h-[460px] rounded-2xl"}`}
        style={{ "--mm-canvas": palette.canvas, "--mm-text": palette.text, background: palette.canvas } as React.CSSProperties}
      >
        {/* ---- Toolbar: two rows on phones ---- */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-card px-2 py-2 text-sm">
          <label className="sr-only" htmlFor="mm-layout">
            Layout
          </label>
          <select
            id="mm-layout"
            value={doc.layout}
            onChange={(e) => apply({ ...doc, layout: e.target.value as M.LayoutKind })}
            className="h-9 rounded-full border border-field-border bg-field px-3 text-sm"
          >
            {LAYOUTS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="mm-theme">
            Colour theme
          </label>
          <select
            id="mm-theme"
            value={doc.theme}
            onChange={(e) => apply({ ...doc, theme: e.target.value as M.ThemeId })}
            className="h-9 rounded-full border border-field-border bg-field px-3 text-sm"
          >
            {THEMES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
          <div className="relative min-w-[9rem] flex-1 sm:max-w-[16rem]">
            <label htmlFor="mm-search" className="sr-only">
              Search topics
            </label>
            <input
              id="mm-search"
              ref={searchInput}
              type="search"
              value={query}
              placeholder="Search topics…"
              onChange={(e) => {
                setQuery(e.target.value);
                setMatchIndex(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  runSearch(e.shiftKey ? matchIndex - 1 : matches.length && query ? matchIndex + (selected[0] === matches[matchIndex] ? 1 : 0) : 0);
                }
                if (e.key === "Escape") setQuery("");
              }}
              className="h-9 w-full rounded-full border border-field-border bg-field pl-3 pr-16 text-sm"
            />
            {query.trim().length >= 2 && (
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted" aria-live="polite">
                {matches.length ? `${Math.min(matchIndex + 1, matches.length)}/${matches.length}` : "0"}
              </span>
            )}
          </div>
          <span className="hidden flex-1 sm:block" />
          <ToolButton label={outline ? "Show the map" : "Show as outline"} onClick={() => setOutline((o) => !o)} pressed={outline}>
            <path d="M4 6h16M8 12h12M8 18h12M4 12h.01M4 18h.01" />
          </ToolButton>
          <ToolButton label={fullscreen ? "Exit full screen" : "Full screen"} onClick={() => setFullscreen((f) => !f)} pressed={fullscreen}>
            <path d={fullscreen ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"} />
          </ToolButton>

          {/* second row on phones */}
          <div className="flex w-full flex-wrap items-center gap-1 sm:w-auto">
            <ToolButton label="Zoom out" onClick={() => void rf.zoomOut({ duration: 200 })} disabled={outline}>
              <path d="M5 12h14" />
            </ToolButton>
            <ToolButton label="Zoom in" onClick={() => void rf.zoomIn({ duration: 200 })} disabled={outline}>
              <path d="M5 12h14M12 5v14" />
            </ToolButton>
            <ToolButton label="Fit to screen" onClick={() => void rf.fitView({ duration: 350, padding: 0.15 })} disabled={outline}>
              <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M9 12h6" />
            </ToolButton>
            <ToolButton label="Expand all" onClick={() => apply(M.setAllCollapsed(doc, false))}>
              <path d="M12 4v16M4 12h16" />
            </ToolButton>
            <ToolButton label="Collapse all" onClick={() => apply(M.setAllCollapsed(doc, true))}>
              <path d="M4 12h16" />
              <circle cx="12" cy="12" r="8" />
            </ToolButton>
            <ToolButton label="Undo (Ctrl+Z)" onClick={() => setHistory(M.undo)} disabled={!history.past.length}>
              <path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
            </ToolButton>
            <ToolButton label="Redo (Ctrl+Shift+Z)" onClick={() => setHistory(M.redo)} disabled={!history.future.length}>
              <path d="m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
            </ToolButton>
            <ToolButton label="Reset layout" onClick={() => apply(M.resetLayout(doc))} disabled={!Object.keys(doc.manual).length}>
              <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
            </ToolButton>
            <ExportMenu onExport={doExport} disabled={outline} />
            <button
              type="button"
              onClick={save}
              disabled={saving || !userId}
              title={userId ? "Save this map to your account" : "Log in to save"}
              className="btn-primary h-9 px-3.5 py-0 text-sm"
            >
              {saving ? "Saving…" : unsaved ? "Save map •" : "Save map"}
            </button>
          </div>
        </div>

        {/* ---- Map or outline ---- */}
        <div
          ref={container}
          tabIndex={0}
          onKeyDown={onKeyDown}
          aria-label="Mind map. Arrow keys move between topics; Enter renames, Tab adds a child, Shift+Enter a sibling, Space folds, Delete removes."
          className="relative min-h-0 flex-1 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--mm-text)]"
        >
          {/* Floats over the map, so selecting a topic never shifts the canvas under the pointer. */}
          {(focusPath.length > 0 || selected.length > 0 || status) && (
            <div className="absolute inset-x-2 top-2 z-10 flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card/95 px-2.5 py-1.5 text-xs shadow-sm backdrop-blur">
              {focusPath.length > 0 && (
                <nav aria-label="Focused branch" className="flex flex-wrap items-center gap-1">
                  <button type="button" onClick={() => setFocusId(null)} className="rounded-full px-2 py-1 font-semibold hover:bg-subtle">
                    Whole map
                  </button>
                  {focusPath.slice(1).map((t, i, arr) => (
                    <span key={t.id} className="flex items-center gap-1">
                      <span aria-hidden="true" className="text-muted">
                        ›
                      </span>
                      <button
                        type="button"
                        onClick={() => setFocusId(i === arr.length - 1 ? focusId : t.id)}
                        aria-current={i === arr.length - 1 ? "location" : undefined}
                        className="rounded-full px-2 py-1 hover:bg-subtle aria-[current=location]:font-semibold"
                      >
                        {t.label}
                      </button>
                    </span>
                  ))}
                </nav>
              )}
              {single && !outline && (
                <div className="flex flex-wrap items-center gap-1" aria-label="Selected topic">
                  <MiniButton onClick={() => addChildTo(single)} title="Tab">
                    + Child
                  </MiniButton>
                  {single !== doc.root.id && (
                    <MiniButton onClick={() => addSiblingTo(single)} title="Shift+Enter">
                      + Sibling
                    </MiniButton>
                  )}
                  <MiniButton onClick={() => setEditingId(single)} title="Enter">
                    Rename
                  </MiniButton>
                  {single !== doc.root.id && <MiniButton onClick={removeSelected} title="Delete">Delete</MiniButton>}
                  {singleTopic && singleTopic.children.length > 0 && single !== visibleRoot.id && (
                    <MiniButton onClick={() => setFocusId(single)} title="Double-click a topic">
                      Focus
                    </MiniButton>
                  )}
                  {onAskTutor && singleTopic && (
                    <MiniButton onClick={() => onAskTutor(singleTopic.note ? `${singleTopic.label}: ${singleTopic.note}` : singleTopic.label)}>
                      Ask the tutor about this
                    </MiniButton>
                  )}
                </div>
              )}
              {selectedTopics.length >= 2 && !outline && (
                <div className="flex flex-wrap items-center gap-1" aria-label="Selected topics">
                  <span className="px-1 text-muted">{selectedTopics.length} selected:</span>
                  <MiniButton onClick={() => apply(M.addSummary(doc, selectedTopics, "Summary"))} disabled={!siblingRun} title={siblingRun ? "" : "Select topics that share a parent"}>
                    Summary
                  </MiniButton>
                  <MiniButton onClick={() => apply(M.addBoundary(doc, selectedTopics))} disabled={!boundaryOk} title={boundaryOk ? "" : "Select topics that share a parent"}>
                    Boundary
                  </MiniButton>
                  <MiniButton
                    onClick={() => apply(M.addRelationship(doc, selectedTopics[0], selectedTopics[1]))}
                    disabled={selectedTopics.length !== 2}
                    title={selectedTopics.length === 2 ? "" : "Select exactly two topics"}
                  >
                    Relationship
                  </MiniButton>
                </div>
              )}
              {single && singleTopic && !outline && (
                <MiniButton onClick={() => apply(M.addBoundary(doc, [single]))} disabled={single === doc.root.id}>
                  Boundary
                </MiniButton>
              )}
              {selectedExtra && (
                <div className="flex items-center gap-1">
                  {(doc.summaries.some((s) => s.id === selectedExtra) || doc.relationships.some((r) => r.id === selectedExtra)) && (
                    <MiniButton onClick={() => setEditingExtraId(selectedExtra)}>Edit label</MiniButton>
                  )}
                  <MiniButton onClick={removeSelected}>Remove</MiniButton>
                </div>
              )}
              {status && (
                <p role="status" className="ml-auto text-muted">
                  {status}
                </p>
              )}
            </div>
          )}

          {outline ? (
            <MapOutline
              doc={doc}
              onSelect={(id) => {
                setOutline(false);
                setSelected([id]);
                setHistory((h) => ({ ...h, present: M.revealTopics(h.present, [id]) }));
                zoomTo([id]);
              }}
            />
          ) : (
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={NODE_TYPES}
              edgeTypes={EDGE_TYPES}
              onNodesChange={onNodesChange}
              onNodeDragStop={onNodeDragStop}
              onNodeClick={(e, node) => {
                setPinnedNote(false);
                setSelected((s) => (e.shiftKey || e.metaKey || e.ctrlKey ? (s.includes(node.id) ? s.filter((x) => x !== node.id) : [...s, node.id]) : [node.id]));
                container.current?.focus();
              }}
              onNodeDoubleClick={(_, node) => {
                if (node.type === "topic" && node.id !== visibleRoot.id && M.findTopic(doc.root, node.id)?.children.length) setFocusId(node.id);
                else if (node.type === "topic") setEditingId(node.id);
              }}
              onEdgeClick={(_, edge) => edge.type === "relation" && setSelected([edge.id])}
              onPaneClick={() => {
                setSelected([]);
                setNoteId(null);
                setPinnedNote(false);
              }}
              fitView
              fitViewOptions={{ padding: 0.15 }}
              minZoom={0.1}
              maxZoom={2.5}
              nodesConnectable={false}
              selectNodesOnDrag={false}
              deleteKeyCode={null}
              selectionKeyCode={null}
              multiSelectionKeyCode={null}
              colorMode={dark ? "dark" : "light"}
              style={{ background: palette.canvas }}
            >
              {noteTopic?.note && (
                <NodeToolbar nodeId={noteTopic.id} isVisible position={Position.Bottom} offset={8}>
                  <div role="tooltip" className="max-w-64 rounded-xl border border-border bg-card px-3 py-2 text-xs leading-relaxed text-foreground shadow-lg">
                    <p className="font-semibold">{noteTopic.label}</p>
                    <p className="mt-0.5">{noteTopic.note}</p>
                  </div>
                </NodeToolbar>
              )}
              <MiniMap
                className="mm-minimap !hidden md:!block"
                pannable
                zoomable
                nodeColor={(n) => (n.type === "topic" ? (n.data.level === "sub" ? (n.data.line as string) : (n.data.fill as string)) : "transparent")}
                maskColor="color-mix(in srgb, var(--background) 58%, transparent)"
                style={{ background: palette.canvas }}
                ariaLabel="Mini map"
              />
            </ReactFlow>
          )}
        </div>
      </div>
    </MapActionsContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Small toolbar pieces
// ---------------------------------------------------------------------------

function ToolButton({ label, onClick, disabled, pressed, children }: { label: string; onClick: () => void; disabled?: boolean; pressed?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className="grid h-9 w-9 place-items-center rounded-full hover:bg-subtle disabled:opacity-35 aria-pressed:bg-subtle"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </button>
  );
}

function MiniButton({ onClick, disabled, title, children }: { onClick: () => void; disabled?: boolean; title?: string; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title} className="rounded-full border border-border bg-card px-2.5 py-1 font-medium hover:bg-subtle disabled:opacity-40">
      {children}
    </button>
  );
}

function ExportMenu({ onExport, disabled }: { onExport: (f: ExportFormat) => void; disabled?: boolean }) {
  return (
    <details className="relative">
      <summary
        aria-label="Download"
        title="Download as PNG, SVG or PDF"
        className={`grid h-9 w-9 cursor-pointer list-none place-items-center rounded-full hover:bg-subtle [&::-webkit-details-marker]:hidden ${disabled ? "pointer-events-none opacity-35" : ""}`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" />
        </svg>
      </summary>
      <div className="absolute right-0 z-20 mt-1 flex w-32 flex-col rounded-xl border border-border bg-card p-1 shadow-lg">
        {(["png", "svg", "pdf"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={(e) => {
              (e.currentTarget.closest("details") as HTMLDetailsElement).open = false;
              onExport(f);
            }}
            className="rounded-lg px-3 py-1.5 text-left text-sm hover:bg-subtle"
          >
            {f.toUpperCase()}
          </button>
        ))}
      </div>
    </details>
  );
}

