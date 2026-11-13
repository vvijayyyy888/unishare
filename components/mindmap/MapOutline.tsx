"use client";

import type { MindMapDoc, Topic } from "@/lib/mindmap/model";
import { MARKER_INFO } from "./MapNodes";

/** The same map as a nested list: quick to read, and fully usable with a screen reader. */
export default function MapOutline({ doc, onSelect }: { doc: MindMapDoc; onSelect?: (id: string) => void }) {
  const summaryFor = (parentId: string) => doc.summaries.filter((s) => s.parentId === parentId);
  const item = (t: Topic, depth: number) => (
    <li key={t.id} className={depth === 1 ? "mt-3" : "mt-1"}>
      <button
        type="button"
        onClick={() => onSelect?.(t.id)}
        className={`text-left hover:underline ${depth === 0 ? "text-lg font-semibold" : depth === 1 ? "font-semibold" : ""}`}
      >
        {t.marker && <span className="mr-1.5 text-xs font-semibold uppercase tracking-wide text-muted">[{MARKER_INFO[t.marker].label}]</span>}
        {t.label}
      </button>
      {t.note && <p className="text-sm text-muted">{t.note}</p>}
      {summaryFor(t.id).map((s) => (
        <p key={s.id} className="text-sm italic text-muted">
          Summary: {s.label}
        </p>
      ))}
      {t.children.length > 0 && (
        <ul className={`${depth === 0 ? "" : "ml-5 border-l border-border pl-3"} list-none`}>{t.children.map((c) => item(c, depth + 1))}</ul>
      )}
    </li>
  );
  return (
    <div className="h-full overflow-auto px-4 py-4 sm:px-6">
      <ul aria-label="Mind map outline" className="list-none">
        {item(doc.root, 0)}
      </ul>
      {doc.relationships.length > 0 && (
        <section className="mt-6">
          <h4 className="text-sm font-semibold">Relationships</h4>
          <ul className="mt-1 list-disc pl-5 text-sm">
            {doc.relationships.map((r) => {
              const find = (id: string, t: Topic = doc.root): Topic | undefined => (t.id === id ? t : t.children.map((c) => find(id, c)).find(Boolean));
              return (
                <li key={r.id}>
                  {find(r.fromId)?.label} → {find(r.toId)?.label}
                  {r.label ? ` (${r.label})` : ""}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
