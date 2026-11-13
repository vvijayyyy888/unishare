// The editable mind map: a tree of topics plus XMind-style extras (summary
// brackets, boundaries, relationship lines) and manual positions. Every edit is
// a pure function returning a new document, so undo/redo is a list of documents.

import type { MindMapNode } from "../types";

export const MARKERS = ["important", "question", "idea", "example", "warning"] as const;
export type Marker = (typeof MARKERS)[number];
export type LayoutKind = "mindmap" | "logic" | "org" | "tree";
export type ThemeId = "classic" | "pastel" | "mono" | "ocean";

export interface Topic {
  id: string;
  label: string;
  note?: string;
  marker?: Marker;
  collapsed?: boolean;
  children: Topic[];
}

/** A curly bracket next to a run of sibling topics (`fromId` … `toId`), with a label. */
export interface SummaryCallout {
  id: string;
  parentId: string;
  fromId: string;
  toId: string;
  label: string;
}

/** A soft outline around a run of sibling topics (and their subtopics). */
export interface Boundary {
  id: string;
  parentId: string;
  fromId: string;
  toId: string;
  label?: string;
}

/** A dashed arrow between any two topics. */
export interface Relationship {
  id: string;
  fromId: string;
  toId: string;
  label: string;
}

export interface MindMapDoc {
  version: 1;
  root: Topic;
  summaries: SummaryCallout[];
  boundaries: Boundary[];
  relationships: Relationship[];
  /** Topics dragged to a position by hand, until "Reset layout". */
  manual: Record<string, { x: number; y: number }>;
  layout: LayoutKind;
  theme: ThemeId;
}

let counter = 0;
export const newId = () => `t${Date.now().toString(36)}${(counter++).toString(36)}`;

/** A map large enough that deeper levels start collapsed, so it stays readable and smooth. */
const COLLAPSE_ABOVE = 60;

/** Build an editable document from the AI's tree. */
export function fromAiTree(tree: MindMapNode): MindMapDoc {
  const summaries: SummaryCallout[] = [];
  const convert = (node: MindMapNode): Topic => {
    const topic: Topic = {
      id: newId(),
      label: node.label.trim(),
      note: node.note?.trim() || undefined,
      marker: node.marker && (MARKERS as readonly string[]).includes(node.marker) ? (node.marker as Marker) : undefined,
      children: (node.children ?? []).map(convert),
    };
    if (node.summary?.trim() && topic.children.length >= 2) {
      summaries.push({ id: newId(), parentId: topic.id, fromId: topic.children[0].id, toId: topic.children.at(-1)!.id, label: node.summary.trim() });
    }
    return topic;
  };
  let root = convert(tree);
  if (countTopics(root) > COLLAPSE_ABOVE) {
    root = mapTopics(root, (t, depth) => (depth >= 2 && t.children.length ? { ...t, collapsed: true } : t));
  }
  return { version: 1, root, summaries, boundaries: [], relationships: [], manual: {}, layout: "logic", theme: "classic" };
}

/** The plain tree again (for the AI-compatible shape, export or outline). */
export function toAiTree(t: Topic): MindMapNode {
  return {
    label: t.label,
    ...(t.note ? { note: t.note } : {}),
    ...(t.marker ? { marker: t.marker } : {}),
    ...(t.children.length ? { children: t.children.map(toAiTree) } : {}),
  };
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

export function countTopics(t: Topic): number {
  return 1 + t.children.reduce((n, c) => n + countTopics(c), 0);
}

export function findTopic(root: Topic, id: string): Topic | undefined {
  if (root.id === id) return root;
  for (const c of root.children) {
    const hit = findTopic(c, id);
    if (hit) return hit;
  }
  return undefined;
}

/** Topics from the root down to `id` (inclusive), or [] if not found. */
export function pathTo(root: Topic, id: string): Topic[] {
  if (root.id === id) return [root];
  for (const c of root.children) {
    const p = pathTo(c, id);
    if (p.length) return [root, ...p];
  }
  return [];
}

export function parentOf(root: Topic, id: string): Topic | undefined {
  const p = pathTo(root, id);
  return p.length > 1 ? p[p.length - 2] : undefined;
}

export function allTopics(root: Topic): Topic[] {
  return [root, ...root.children.flatMap(allTopics)];
}

/** Ids of `t` and everything under it. */
export function subtreeIds(t: Topic): string[] {
  return [t.id, ...t.children.flatMap(subtreeIds)];
}

// ---------------------------------------------------------------------------
// Editing (each returns a new document)
// ---------------------------------------------------------------------------

function mapTopics(t: Topic, fn: (t: Topic, depth: number) => Topic, depth = 0): Topic {
  const next = fn(t, depth);
  return { ...next, children: next.children.map((c) => mapTopics(c, fn, depth + 1)) };
}

const update = (doc: MindMapDoc, id: string, fn: (t: Topic) => Topic): MindMapDoc => ({
  ...doc,
  root: mapTopics(doc.root, (t) => (t.id === id ? fn(t) : t)),
});

export const rename = (doc: MindMapDoc, id: string, label: string) => update(doc, id, (t) => ({ ...t, label: label.trim() || t.label }));
export const setNote = (doc: MindMapDoc, id: string, note: string) => update(doc, id, (t) => ({ ...t, note: note.trim() || undefined }));
export const setMarker = (doc: MindMapDoc, id: string, marker: Marker | undefined) => update(doc, id, (t) => ({ ...t, marker }));

export function addChild(doc: MindMapDoc, parentId: string, label = "New topic"): { doc: MindMapDoc; id: string } {
  const id = newId();
  return { doc: update(doc, parentId, (t) => ({ ...t, collapsed: false, children: [...t.children, { id, label, children: [] }] })), id };
}

export function addSibling(doc: MindMapDoc, id: string, label = "New topic"): { doc: MindMapDoc; id: string } | null {
  const parent = parentOf(doc.root, id);
  if (!parent) return null;
  const newIdValue = newId();
  const index = parent.children.findIndex((c) => c.id === id);
  return {
    doc: update(doc, parent.id, (t) => ({
      ...t,
      children: [...t.children.slice(0, index + 1), { id: newIdValue, label, children: [] }, ...t.children.slice(index + 1)],
    })),
    id: newIdValue,
  };
}

/** Remove a topic (not the root) and anything that pointed at it. */
export function removeTopic(doc: MindMapDoc, id: string): MindMapDoc {
  const parent = parentOf(doc.root, id);
  const topic = findTopic(doc.root, id);
  if (!parent || !topic) return doc;
  const gone = new Set(subtreeIds(topic));
  const siblings = parent.children.filter((c) => c.id !== id);
  // Brackets and boundaries keep their run of siblings if one end was removed.
  const fixRange = <T extends { parentId: string; fromId: string; toId: string }>(r: T): T | null => {
    if (gone.has(r.parentId)) return null;
    if (r.parentId !== parent.id) return r;
    const ids = parent.children.map((c) => c.id);
    let from = ids.indexOf(r.fromId);
    let to = ids.indexOf(r.toId);
    const removed = ids.indexOf(id);
    if (removed < from || removed > to) return r;
    if (from === removed) from++;
    if (to === removed) to--;
    if (to - from < 0) return null;
    return { ...r, fromId: ids[from], toId: ids[to] };
  };
  const manual = Object.fromEntries(Object.entries(doc.manual).filter(([k]) => !gone.has(k)));
  return {
    ...update(doc, parent.id, (t) => ({ ...t, children: siblings })),
    summaries: doc.summaries.map(fixRange).filter((s): s is SummaryCallout => s !== null),
    boundaries: doc.boundaries.map(fixRange).filter((b): b is Boundary => b !== null),
    relationships: doc.relationships.filter((r) => !gone.has(r.fromId) && !gone.has(r.toId)),
    manual,
  };
}

export const toggleCollapsed = (doc: MindMapDoc, id: string) => update(doc, id, (t) => ({ ...t, collapsed: !t.collapsed }));

export const setAllCollapsed = (doc: MindMapDoc, collapsed: boolean): MindMapDoc => ({
  ...doc,
  root: mapTopics(doc.root, (t, depth) => (t.children.length && depth >= 1 ? { ...t, collapsed } : { ...t, collapsed: depth === 0 ? false : t.collapsed })),
});

/** Expand every ancestor of `ids` so they are visible (e.g. search results). */
export function revealTopics(doc: MindMapDoc, ids: string[]): MindMapDoc {
  const open = new Set(ids.flatMap((id) => pathTo(doc.root, id).slice(0, -1).map((t) => t.id)));
  if (![...open].some((id) => findTopic(doc.root, id)?.collapsed)) return doc;
  return { ...doc, root: mapTopics(doc.root, (t) => (open.has(t.id) && t.collapsed ? { ...t, collapsed: false } : t)) };
}

/**
 * The run of siblings covering `ids` (they must share a parent), as
 * { parentId, fromId, toId }; null if they aren't siblings.
 */
export function siblingRange(doc: MindMapDoc, ids: string[]) {
  if (ids.length < 1) return null;
  const parents = new Set(ids.map((id) => parentOf(doc.root, id)?.id));
  if (parents.size !== 1 || parents.has(undefined)) return null;
  const parent = parentOf(doc.root, ids[0])!;
  const indexes = ids.map((id) => parent.children.findIndex((c) => c.id === id)).sort((a, b) => a - b);
  return { parentId: parent.id, fromId: parent.children[indexes[0]].id, toId: parent.children[indexes.at(-1)!].id };
}

export function addSummary(doc: MindMapDoc, ids: string[], label = "Summary"): MindMapDoc | null {
  const range = siblingRange(doc, ids);
  if (!range || ids.length < 2) return null;
  return { ...doc, summaries: [...doc.summaries, { id: newId(), ...range, label }] };
}

export function addBoundary(doc: MindMapDoc, ids: string[]): MindMapDoc | null {
  const range = siblingRange(doc, ids);
  if (!range) return null;
  return { ...doc, boundaries: [...doc.boundaries, { id: newId(), ...range }] };
}

export function addRelationship(doc: MindMapDoc, fromId: string, toId: string, label = "relates to"): MindMapDoc {
  if (fromId === toId) return doc;
  return { ...doc, relationships: [...doc.relationships, { id: newId(), fromId, toId, label }] };
}

export const relabelSummary = (doc: MindMapDoc, id: string, label: string): MindMapDoc => ({
  ...doc,
  summaries: doc.summaries.map((s) => (s.id === id ? { ...s, label: label.trim() || s.label } : s)),
});
export const relabelRelationship = (doc: MindMapDoc, id: string, label: string): MindMapDoc => ({
  ...doc,
  relationships: doc.relationships.map((r) => (r.id === id ? { ...r, label: label.trim() } : r)),
});
export const removeExtra = (doc: MindMapDoc, id: string): MindMapDoc => ({
  ...doc,
  summaries: doc.summaries.filter((s) => s.id !== id),
  boundaries: doc.boundaries.filter((b) => b.id !== id),
  relationships: doc.relationships.filter((r) => r.id !== id),
});

export const moveManually = (doc: MindMapDoc, id: string, x: number, y: number): MindMapDoc => ({ ...doc, manual: { ...doc.manual, [id]: { x, y } } });
export const resetLayout = (doc: MindMapDoc): MindMapDoc => ({ ...doc, manual: {} });

// ---------------------------------------------------------------------------
// Undo / redo
// ---------------------------------------------------------------------------

export interface History {
  past: MindMapDoc[];
  present: MindMapDoc;
  future: MindMapDoc[];
}

const MAX_HISTORY = 100;

export const historyOf = (doc: MindMapDoc): History => ({ past: [], present: doc, future: [] });
export const commit = (h: History, next: MindMapDoc): History =>
  next === h.present ? h : { past: [...h.past, h.present].slice(-MAX_HISTORY), present: next, future: [] };
export const undo = (h: History): History =>
  h.past.length ? { past: h.past.slice(0, -1), present: h.past.at(-1)!, future: [h.present, ...h.future] } : h;
export const redo = (h: History): History =>
  h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h;

/** True if `value` looks like a saved document this version can open. */
export function isMindMapDoc(value: unknown): value is MindMapDoc {
  const v = value as MindMapDoc | null;
  return !!v && v.version === 1 && typeof v.root?.label === "string" && Array.isArray(v.root.children) && Array.isArray(v.summaries);
}
