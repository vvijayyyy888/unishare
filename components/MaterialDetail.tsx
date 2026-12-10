"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { languageLabel, termYearLabel } from "@/lib/courses";
import { formatDate, formatSize, roleLabel } from "@/lib/format";
import { MODERATION_NOTICE } from "@/lib/moderation";
import { enterMaterialPage, isFilePaneCollapsed, setFilePaneCollapsed } from "@/lib/layout-prefs";
import { rememberOpened } from "@/lib/recent-materials";
import { setQuote } from "@/lib/tutor-session";
import type { GeneratedTool, Material, MaterialFile, StudyTool } from "@/lib/types";
import { useAuth } from "./AuthProvider";
import AppealDialog from "./AppealDialog";
import { MaterialTypeBadge, ModerationBadge, RoleBadge, SectorBadge } from "./Badges";
import { ReportButton } from "./ReportDialog";
import { SaveButton } from "./SaveToLibrary";
import FileViewer from "./FileViewer";
import GeneratedToolPanel from "./GeneratedToolPanel";
import QuizPanel from "./QuizPanel";
import SplitPanes, { FILE_PANE_ID, FilePaneToggle, type PaneTab } from "./SplitPanes";
import StudyBar, { STUDY_TOOLS, ToolIcon } from "./StudyBar";
import SummaryPanel from "./SummaryPanel";
import TutorChat from "./TutorChat";
import { VisibilityBadge, VisibilityToggle } from "./Visibility";

// Mind map and core concepts share one panel; summary, quiz and tutor have their own.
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
  const from = params.get("from");
  const back =
    from === "mine"
      ? { href: "/my-uploads", label: "Back to My uploads" }
      : from === "library"
        ? { href: "/library", label: "Back to Library" }
        : { href: "/browse", label: "Back to Browse" };
  const [visibility, setVisibility] = useState(material.visibility);
  const [appealing, setAppealing] = useState(false);
  const notice = material.moderationStatus === "active" ? null : MODERATION_NOTICE[material.moderationStatus];
  const moderated = notice !== null;
  // ?tool=summary (used after an upload) opens that tool; ?file=2 opens that file.
  const requestedTool = params.get("tool");
  // Opening a tool only shows it, ready to generate: no tool calls the AI until Generate is clicked.
  const [activeTool, setActiveTool] = useState<StudyTool | null>(() =>
    STUDY_TOOLS.some((t) => t.id === requestedTool) ? (requestedTool as StudyTool) : "summary",
  );
  const [tab, setTab] = useState<PaneTab>(requestedTool ? "study" : "file");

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

  // Until the student chooses, material pages open with the main sidebar collapsed to icons (more room to read).
  useEffect(() => enterMaterialPage(), []);

  // For Home's "Continue" row (this device only).
  const viewerId = auth.status === "signedIn" ? auth.user.id : null;
  useEffect(() => {
    if (viewerId) rememberOpened(viewerId, material.id);
  }, [viewerId, material.id]);

  function select(tool: StudyTool) {
    setActiveTool(tool);
  }

  function askTutor(text: string) {
    setQuote(material.id, text);
    select("tutor");
    setTab("study");
  }

  // A page the tutor cited: shown in the file viewer, bringing the file pane into view.
  const [jump, setJump] = useState<{ file: number; page: number; at: number } | null>(null);
  function openCitation(file: number, page: number) {
    setJump((old) => ({ file, page, at: (old?.at ?? 0) + 1 }));
    setTab("file");
    if (isFilePaneCollapsed()) setFilePaneCollapsed(false);
    requestAnimationFrame(() => document.getElementById(FILE_PANE_ID)?.scrollIntoView({ block: "nearest" }));
  }

  const toolMeta = STUDY_TOOLS.find((t) => t.id === activeTool);

  return (
    <div data-wide className="space-y-5">
      <header className="space-y-3">
        {/* Back to the list the material was opened from (?from=mine: My uploads), as an arrow only. */}
        <Link
          href={back.href}
          aria-label={back.label}
          title={back.label}
          className="-ml-2 grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-subtle hover:text-foreground"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 12H5m6-6-6 6 6 6" />
          </svg>
        </Link>
        <div className="flex flex-wrap items-center gap-1.5">
          <MaterialTypeBadge type={material.materialType} />
          <SectorBadge sector={material.sector} />
          <RoleBadge role={material.role} />
          {(isOwner || visibility === "private") && <VisibilityBadge visibility={visibility} />}
          {moderated && <ModerationBadge status={material.moderationStatus} />}
          <span className="ml-auto flex items-center gap-2">
            <SaveButton material={material} variant="label" ownUpload={isOwner} />
            <ReportButton material={material} uploaderId={material.uploaderId} className="btn-ghost -mr-2 text-muted hover:text-foreground" />
          </span>
        </div>
        {notice && isOwner && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border-l-4 border-danger-border bg-danger-soft px-4 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{notice.title}</p>
              <p className="mt-0.5">{notice.text}</p>
              {material.moderationReason && <p className="mt-0.5 text-muted">Reason: {material.moderationReason}</p>}
            </div>
            <button type="button" onClick={() => setAppealing(true)} className="btn-primary px-4 py-1.5">
              Appeal
            </button>
          </div>
        )}
        {moderated && !isOwner && (
          <p role="status" className="rounded-2xl border-l-4 border-danger-border bg-danger-soft px-4 py-3 text-sm">
            This material is {material.moderationStatus}. You can see it because you&apos;re a moderator; others can&apos;t.{" "}
            <Link href="/admin/reports" className="link font-medium">
              Open the moderation queue
            </Link>
          </p>
        )}
        {appealing && auth.status === "signedIn" && <AppealDialog material={material} userId={auth.user.id} onClose={() => setAppealing(false)} />}
        <h1 className="max-w-5xl text-2xl font-semibold leading-tight tracking-tight sm:text-4xl">{material.title}</h1>
        <p className="flex flex-wrap gap-x-2 text-sm text-muted">
          {material.course && (
            <>
              <span className="font-medium text-foreground">{material.course}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          {material.university && (
            <>
              <span>{material.university}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          {material.professorName && (
            <>
              <span>Prof. {material.professorName}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          {termYearLabel(material.term, material.academicYear) && (
            <>
              <span>{termYearLabel(material.term, material.academicYear)}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          {material.language && (
            <>
              <span>{languageLabel(material.language)}</span>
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
        leftLabel={viewerFiles.length > 1 ? `${material.fileName} · ${viewerFiles.length} files` : material.fileName}
        left={
          <QuotableArea onAsk={askTutor}>
            <FileViewer
              files={viewerFiles}
              initialIndex={Number(params.get("file")) || 0}
              materialId={material.id}
              isOwner={isOwner}
              headerStart={<FilePaneToggle />}
              jump={jump}
            />
          </QuotableArea>
        }
        right={
          // The tutor fills the pane's height on wide screens (its headings are then for screen readers only),
          // so the conversation gets as much room as there is.
          <div className={activeTool === "tutor" ? "relative flex flex-col gap-4 p-1 xl:h-full xl:gap-3 xl:p-4" : "space-y-4 p-1 xl:p-6"}>
            <h2 className={`text-xl font-semibold tracking-tight ${activeTool === "tutor" ? "xl:sr-only" : ""}`}>Study with AI</h2>
            <StudyBar active={activeTool} onSelect={select} compact={activeTool === "tutor"} />
            <div
              className={`min-h-40 rounded-2xl border border-border p-4 sm:p-6 xl:border-0 xl:p-0 ${
                activeTool === "tutor" ? "xl:flex xl:min-h-0 xl:flex-1 xl:flex-col" : "xl:pt-2"
              }`}
            >
              {!activeTool || !toolMeta ? (
                <p className="py-10 text-center text-sm text-muted">
                  Pick a study tool above to get started. Tip: select text in the file to ask the tutor about it.
                </p>
              ) : (
                <>
                  <div className={`mb-4 flex items-center justify-between gap-2 ${activeTool === "tutor" ? "xl:sr-only" : ""}`}>
                    <h3 className="flex items-center gap-2 text-lg font-semibold">
                      <ToolIcon tool={toolMeta.id} className="h-5 w-5" />
                      {toolMeta.label}
                    </h3>
                  </div>
                  {activeTool === "tutor" ? (
                    <TutorChat materialId={material.id} materialTitle={material.title} materialType={material.materialType} files={viewerFiles} onCite={openCitation} />
                  ) : activeTool === "quiz" ? (
                    <QuizPanel materialId={material.id} />
                  ) : activeTool === "summary" ? (
                    <SummaryPanel materialId={material.id} fileName={material.fileName} />
                  ) : isGenerated(activeTool) ? (
                    <GeneratedToolPanel key={activeTool} tool={activeTool} materialId={material.id} title={material.title} onAskTutor={askTutor} />
                  ) : null}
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
