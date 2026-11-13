"use client";

import dynamic from "next/dynamic";
import type { MindMapNode } from "@/lib/types";

// React Flow and the editor are only downloaded when the Mind map tab is opened.
const MindMapEditor = dynamic(() => import("./mindmap/MindMapEditor"), {
  ssr: false,
  loading: () => (
    <div role="status" className="grid h-[min(78vh,720px)] min-h-[460px] place-items-center rounded-2xl border border-border bg-subtle">
      <p className="flex items-center gap-2 text-sm text-muted">
        <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        Opening the mind map editor…
      </p>
    </div>
  ),
});

export default function MindMapView({
  root,
  materialId,
  title,
  onAskTutor,
}: {
  root: MindMapNode;
  materialId: string;
  title: string;
  onAskTutor?: (text: string) => void;
}) {
  if (!root.children?.length) {
    return <p className="py-8 text-center text-sm text-muted">The AI didn&apos;t find enough structure for a mind map. Try Regenerate.</p>;
  }
  // A new AI map (Regenerate) starts a fresh editor.
  return <MindMapEditor key={JSON.stringify(root).length + root.label} root={root} materialId={materialId} title={title} onAskTutor={onAskTutor} />;
}
