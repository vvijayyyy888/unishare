"use client";

import { useEffect } from "react";
import { generate } from "@/lib/ai";
import { cancelGeneration, lookupSaved, startGeneration, useToolRun } from "@/lib/study-tools";
import type { GeneratedTool, ToolResultMap } from "@/lib/types";
import ConceptsView from "./ConceptsView";
import GenerateBar from "./GenerateBar";
import MindMapView from "./MindMapView";

/** Mind map and core concepts have no options: one combination. */
const OPTIONS_ID = "default";

const DESCRIPTIONS: Record<GeneratedTool, string> = {
  mindmap: "A mind map of the material's main themes and how they connect. You can rearrange, edit and export it.",
  concepts: "The 5 to 10 core concepts you must understand, each with a plain-language definition and why it matters.",
};

/**
 * The Mind map and Core concepts tabs. They open ready to generate, show a
 * saved result immediately when there is one (no AI call), and only call the
 * AI when the student clicks Generate or Regenerate.
 */
export default function GeneratedToolPanel<T extends GeneratedTool>({
  tool,
  materialId,
  title,
  onAskTutor,
}: {
  tool: T;
  materialId: string;
  title: string;
  onAskTutor: (text: string) => void;
}) {
  const run = useToolRun<ToolResultMap[T]>(materialId, tool);

  // A database read for a saved result, never an AI call.
  useEffect(() => {
    void lookupSaved(materialId, tool, OPTIONS_ID, async (signal) => (await generate(tool, materialId, { action: "lookup", signal })).result);
  }, [materialId, tool]);

  const busy = !!run.running;
  const action = run.shown ? "regenerate" : "generate";

  function start() {
    const regenerate = action === "regenerate";
    void startGeneration<ToolResultMap[T]>(materialId, tool, {
      optionsId: OPTIONS_ID,
      regenerate,
      run: (signal) => generate(tool, materialId, { action: regenerate ? "regenerate" : "generate", signal }),
    });
  }

  const result = run.shown?.result;

  return (
    <div className="space-y-5">
      <GenerateBar
        description={DESCRIPTIONS[tool]}
        action={action}
        running={busy}
        runningLabel={tool === "mindmap" ? "Building the mind map…" : "Generating…"}
        saved={!!run.shown?.saved}
        checking={run.checking === OPTIONS_ID}
        loginRequired={run.loginRequired}
        onGenerate={start}
        onCancel={() => cancelGeneration(materialId, tool)}
      />

      <p role="status" className="sr-only">
        {run.notice ?? ""}
      </p>
      {run.notice && !busy && <p className="text-sm text-muted">{run.notice}</p>}
      {run.error && !busy && (
        <div role="alert" className="rounded-2xl border-l-4 border-danger-border bg-danger-soft px-4 py-3 text-sm">
          {run.error.message}
        </div>
      )}

      {busy && !result && (
        <div className="flex items-center gap-3 rounded-2xl border border-border px-4 py-3 text-sm" role="status">
          <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-foreground/20 border-t-foreground" />
          {tool === "mindmap" ? "Building the mind map…" : "Finding the core concepts…"}
        </div>
      )}

      {result && (
        <div aria-busy={busy} className={busy ? "pointer-events-none opacity-40 transition-opacity" : "transition-opacity"}>
          {tool === "mindmap" ? (
            <MindMapView root={result as ToolResultMap["mindmap"]} materialId={materialId} title={title} onAskTutor={onAskTutor} />
          ) : (
            <ConceptsView concepts={result as ToolResultMap["concepts"]} onAskTutor={onAskTutor} />
          )}
        </div>
      )}
    </div>
  );
}
