"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { generate } from "@/lib/ai";
import { formatDate, formatSize, roleLabel } from "@/lib/format";
import { setQuote } from "@/lib/tutor-session";
import type { GeneratedTool, Material, MaterialFile, StudyTool, ToolResultMap } from "@/lib/types";
import { useAuth } from "./AuthProvider";
import { MaterialTypeBadge, RoleBadge, SectorBadge } from "./Badges";
import ConceptsView from "./ConceptsView";
import FileViewer from "./FileViewer";
import MindMapView from "./MindMapView";
import QuizPanel from "./QuizPanel";
import SplitPanes, { type PaneTab } from "./SplitPanes";
import StudyBar, { STUDY_TOOLS, ToolIcon } from "./StudyBar";
import SummaryPanel from "./SummaryPanel";
import TutorChat from "./TutorChat";
import { VisibilityBadge, VisibilityToggle } from "./Visibility";

type Results = { [K in GeneratedTool]?: ToolResultMap[K] };

// Summary, quiz and tutor manage their own generation; the others run here.
const isGenerated = (tool: StudyTool | null): tool is GeneratedTool => tool === "mindmap" || tool === "concepts";

export default function MaterialDetail({
  material,
  downloadUrl,
  files,
}: {
  material: Material;
  downloadUrl: string;
  files: MaterialFile[];
}) {
  const params = useSearchParams();
  const router = useRouter();
  const { auth } = useAuth();
  const isOwner = auth.status === "signedIn" && auth.user.id === material.uploaderId;
  const [visibility, setVisibility] = useState(material.visibility);
  // ?tool=summary (used after an upload) opens that tool; ?file=2 opens that file.
  const requestedTool = params.get("tool");
  const [activeTool, setActiveTool] = useState<StudyTool | null>(() =>
    STUDY_TOOLS.some((t) => t.id === requestedTool) && !isGenerated(requestedTool as StudyTool) ? (requestedTool as StudyTool) : null,
  );
  const [tab, setTab] = useState<PaneTab>(requestedTool ? "study" : "file");
  const [results, setResults] = useState<Results>({});
  const [loading, setLoading] = useState<Partial<Record<GeneratedTool, boolean>>>({});
  const [errors, setErrors] = useState<Partial<Record<GeneratedTool, string>>>({});

  // Materials from before multi-file uploads have no file rows: show their one original.
  const viewerFiles: MaterialFile[] = files.length
    ? files
    : [
        {
          id: "original",
          name: material.fileName,
          type: material.fileType === "zip" ? "txt" : material.fileType,
          path: material.filePath,
          sizeBytes: material.sizeBytes,
          url: downloadUrl,
          text: material.content,
        },
      ];

  async function run(tool: GeneratedTool, { fresh = false } = {}) {
    setLoading((l) => ({ ...l, [tool]: true }));
    setErrors((e) => ({ ...e, [tool]: undefined }));
    try {
      const result = await generate(tool, material.id, { fresh });
      setResults((r) => ({ ...r, [tool]: result }));
    } catch (err) {
      setErrors((e) => ({ ...e, [tool]: err instanceof Error ? err.message : "Something went wrong." }));
    } finally {
      setLoading((l) => ({ ...l, [tool]: false }));
    }
  }

  function select(tool: StudyTool) {
    setActiveTool(tool);
    if (isGenerated(tool) && !results[tool] && !loading[tool]) run(tool);
  }

  function askTutor(text: string) {
    setQuote(material.id, text);
    select("tutor");
    setTab("study");
  }

  const toolMeta = STUDY_TOOLS.find((t) => t.id === activeTool);
  // Files without text (e.g. an image OCR couldn't read): the tutor works from the title and description.
  const studyText = material.content.trim() ? material.content : `# ${material.title}\n\n## About this document\n${material.description}`;

  return (
    <div data-wide className="space-y-5">
      <header className="space-y-3">
        <Link href="/" className="btn-ghost -ml-3.5 text-muted hover:text-foreground">
          ← Back to Browse
        </Link>
        <div className="flex flex-wrap items-center gap-1.5">
          <MaterialTypeBadge type={material.materialType} />
          <SectorBadge sector={material.sector} />
          <RoleBadge role={material.role} />
          {(isOwner || visibility === "private") && <VisibilityBadge visibility={visibility} />}
        </div>
        <h1 className="max-w-5xl text-2xl font-semibold leading-tight tracking-tight sm:text-4xl">{material.title}</h1>
        <p className="flex flex-wrap gap-x-2 text-sm text-muted">
          {material.course && (
            <>
              <span className="font-medium text-foreground">{material.course}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span>
            Uploaded by {material.uploaderName} ({roleLabel[material.role].toLowerCase()}) on{" "}
            <time dateTime={material.uploadedAt}>{formatDate(material.uploadedAt)}</time>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {viewerFiles.length > 1 ? `${viewerFiles.length} files, ` : ""}
            {formatSize(material.sizeBytes)}
          </span>
        </p>
        <p className="max-w-4xl leading-relaxed">{material.description}</p>
        {isOwner && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-subtle px-4 py-3 text-sm">
            <p className="min-w-0 flex-1">
              {visibility === "private"
                ? "Private: only you can see this material, its files and its AI results."
                : "Public: anyone can find and study this material."}
            </p>
            <VisibilityToggle
              material={{ id: material.id, title: material.title, visibility }}
              onChanged={(v) => {
                setVisibility(v);
                router.refresh();
              }}
              className="bg-card"
            />
          </div>
        )}
      </header>

      <SplitPanes
        tab={tab}
        onTabChange={setTab}
        left={
          <QuotableArea onAsk={askTutor}>
            <FileViewer files={viewerFiles} initialIndex={Number(params.get("file")) || 0} materialId={material.id} isOwner={isOwner} />
          </QuotableArea>
        }
        right={
          <div className="space-y-4 p-1 xl:p-6">
            <h2 className="text-xl font-semibold tracking-tight">Study with AI</h2>
            <StudyBar active={activeTool} onSelect={select} />
            <div className="min-h-40 rounded-2xl border border-border p-4 sm:p-6 xl:border-0 xl:p-0 xl:pt-2">
              {!activeTool || !toolMeta ? (
                <p className="py-10 text-center text-sm text-muted">
                  Pick a study tool above to get started. Tip: select text in the file to ask the tutor about it.
                </p>
              ) : (
                <>
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-lg font-semibold">
                      <ToolIcon tool={toolMeta.id} className="h-5 w-5" />
                      {toolMeta.label}
                    </h3>
                    {isGenerated(activeTool) && results[activeTool] && !loading[activeTool] && (
                      <button type="button" onClick={() => run(activeTool, { fresh: true })} className="btn-ghost">
                        ↻ Regenerate
                      </button>
                    )}
                  </div>
                  {activeTool === "tutor" ? (
                    <TutorChat materialId={material.id} materialTitle={material.title} materialText={studyText} />
                  ) : activeTool === "quiz" ? (
                    <QuizPanel materialId={material.id} />
                  ) : activeTool === "summary" ? (
                    <SummaryPanel materialId={material.id} fileName={material.fileName} />
                  ) : (
                    <ToolResult
                      tool={activeTool}
                      results={results}
                      loading={!!loading[activeTool]}
                      error={errors[activeTool]}
                      onRetry={() => run(activeTool)}
                      materialId={material.id}
                      title={material.title}
                      onAskTutor={askTutor}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        }
      />
    </div>
  );
}

/**
 * Selecting text inside shows a small "Ask the tutor" button next to the
 * selection, which sends the passage to the AI Tutor.
 */
function QuotableArea({ onAsk, children }: { onAsk: (text: string) => void; children: React.ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  const [pick, setPick] = useState<{ text: string; top: number; left: number } | null>(null);

  function readSelection() {
    const selection = window.getSelection();
    const text = selection?.toString().trim() ?? "";
    if (!selection || selection.rangeCount === 0 || text.length < 3 || !area.current?.contains(selection.anchorNode)) {
      setPick(null);
      return;
    }
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    const top = Math.min(Math.max(rect.top > 64 ? rect.top - 44 : rect.bottom + 8, 8), window.innerHeight - 48);
    const left = Math.min(Math.max(rect.left + rect.width / 2, 90), window.innerWidth - 90);
    setPick({ text, top, left });
  }

  // Hide the button when the selection goes away or the view scrolls.
  useEffect(() => {
    const onChange = () => {
      if (!window.getSelection()?.toString().trim()) setPick(null);
    };
    const hide = () => setPick(null);
    document.addEventListener("selectionchange", onChange);
    window.addEventListener("resize", hide);
    return () => {
      document.removeEventListener("selectionchange", onChange);
      window.removeEventListener("resize", hide);
    };
  }, []);

  return (
    <div
      ref={area}
      className="flex h-full min-h-0 flex-col"
      onMouseUp={() => setTimeout(readSelection, 0)}
      onKeyUp={(e) => e.shiftKey && setTimeout(readSelection, 0)}
      onTouchEnd={() => setTimeout(readSelection, 250)}
      onScrollCapture={() => setPick(null)}
    >
      {children}
      {pick && (
        <button
          type="button"
          // Keep the selection while clicking.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onAsk(pick.text);
            window.getSelection()?.removeAllRanges();
            setPick(null);
          }}
          style={{ top: pick.top, left: pick.left }}
          className="fixed z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-xs font-semibold text-on-primary shadow-lg hover:bg-primary-hover"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
          </svg>
          Ask the tutor
        </button>
      )}
    </div>
  );
}

function ToolResult({
  tool,
  results,
  loading,
  error,
  onRetry,
  materialId,
  title,
  onAskTutor,
}: {
  tool: GeneratedTool;
  results: Results;
  loading: boolean;
  error?: string;
  onRetry: () => void;
  materialId: string;
  title: string;
  onAskTutor: (text: string) => void;
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-3 py-8 text-sm text-muted" role="status">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-foreground border-t-transparent" aria-hidden="true" />
        {tool === "mindmap" ? "Building the mind map…" : "Generating…"}
      </div>
    );
  }
  if (error) {
    return (
      <div className="rounded-xl border border-danger-border bg-danger-soft p-4 text-sm" role="alert">
        {error}{" "}
        <button type="button" onClick={onRetry} className="rounded font-semibold text-danger underline">
          Try again
        </button>
      </div>
    );
  }

  switch (tool) {
    case "mindmap":
      return results.mindmap ? <MindMapView root={results.mindmap} materialId={materialId} title={title} onAskTutor={onAskTutor} /> : null;
    case "concepts":
      return results.concepts ? <ConceptsView concepts={results.concepts} /> : null;
  }
}

export function MaterialDetailSkeleton() {
  return (
    <div data-wide className="space-y-5" aria-busy="true" aria-label="Loading material">
      <div className="h-8 w-36 animate-pulse rounded-full bg-subtle" />
      <div className="h-10 w-2/3 animate-pulse rounded-xl bg-subtle" />
      <div className="h-5 w-1/2 animate-pulse rounded bg-subtle" />
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="h-[60vh] animate-pulse rounded-2xl bg-subtle" />
        <div className="hidden h-[60vh] animate-pulse rounded-2xl bg-subtle xl:block" />
      </div>
    </div>
  );
}
