"use client";

import dynamic from "next/dynamic";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { fetchPreviewStates, requestPreview, type PreviewState } from "@/lib/file-preview";
import { FILE_TYPE_INFO, formatBytes } from "@/lib/file-types";
import type { MaterialFile } from "@/lib/types";
import Markdown from "./Markdown";
import PageViewer, { type PageSize } from "./PageViewer";

// pdf.js is large; only load it when a PDF is shown.
const PdfViewer = dynamic(() => import("./PdfViewer"), {
  ssr: false,
  loading: () => <p className="p-6 text-sm text-muted">Loading the PDF viewer…</p>,
});

/** How often the viewer checks on a preview that's being prepared. */
const PREVIEW_POLL_MS = 4000;

/**
 * The material's files: tabs when there are several, and a viewer that suits
 * each type. PowerPoint and Word files show their server-made PDF preview when
 * it's ready, and their extracted text until then (or on request).
 */
export default function FileViewer({
  files,
  initialIndex = 0,
  materialId,
  isOwner = false,
  headerStart,
  jump,
}: {
  files: MaterialFile[];
  initialIndex?: number;
  materialId: string;
  isOwner?: boolean;
  /** Shown at the start of the file's header row (the material page puts the "Hide file" toggle there). */
  headerStart?: ReactNode;
  /** Show this PDF at this page (a tutor citation); `at` changes with each request. */
  jump?: { file: number; page: number; at: number } | null;
}) {
  const [index, setIndex] = useState(() => Math.min(Math.max(initialIndex, 0), files.length - 1));
  const [jumped, setJumped] = useState(jump?.at);
  if (jump && jump.at !== jumped) {
    setJumped(jump.at);
    setIndex(Math.min(Math.max(jump.file, 0), files.length - 1));
  }
  const tabsId = useId();
  const file = files[index];
  const previews = usePreviews(materialId, files);
  const preview = file.preview ? (previews.states[file.id] ?? file.preview) : undefined;
  const [showText, setShowText] = useState<Record<string, boolean>>({});
  const textMode = !!showText[file.id];
  // An image material (every file a picture): the pictures are its pages, and the tabs follow them.
  const imagePages = files.every(isImage);
  const tabList = useRef<HTMLDivElement>(null);

  // The tabs follow the page being read: keep the selected one in sight (moving only the strip).
  useEffect(() => {
    const list = tabList.current;
    const tab = list?.children[index];
    if (!list || !tab) return;
    const strip = list.getBoundingClientRect();
    const { left, right } = tab.getBoundingClientRect();
    if (left < strip.left) list.scrollBy({ left: left - strip.left - 8, behavior: "instant" });
    else if (right > strip.right) list.scrollBy({ left: right - strip.right + 8, behavior: "instant" });
  }, [index]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {files.length > 1 && (
        <div ref={tabList} role="tablist" aria-label="Files in this material" className="flex shrink-0 gap-1 overflow-x-auto border-b border-border px-2 py-2">
          {files.map((f, i) => (
            <button
              key={f.id}
              id={`${tabsId}-tab-${i}`}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-controls={`${tabsId}-panel`}
              onClick={() => setIndex(i)}
              onKeyDown={(e) => {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                const next = (i + (e.key === "ArrowRight" ? 1 : files.length - 1)) % files.length;
                setIndex(next);
                document.getElementById(`${tabsId}-tab-${next}`)?.focus();
              }}
              tabIndex={i === index ? 0 : -1}
              title={f.name}
              className={`flex max-w-56 shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium ${
                i === index ? "bg-primary text-on-primary" : "text-muted hover:bg-subtle hover:text-foreground"
              }`}
            >
              <span className="rounded bg-current/10 px-1 py-px text-[0.65rem] font-bold uppercase">{f.type}</span>
              <span className="truncate">{f.name.split("/").pop()}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-2.5">
        {headerStart}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold" title={file.name}>
            {file.name}
          </p>
          <p className="text-xs text-muted">
            {FILE_TYPE_INFO[file.type].label} · {formatBytes(file.sizeBytes)}
          </p>
        </div>
        {preview?.status === "ready" && (
          <button
            type="button"
            onClick={() => setShowText((m) => ({ ...m, [file.id]: !textMode }))}
            aria-pressed={textMode}
            className="btn-ghost shrink-0 px-3 py-1.5 text-xs"
          >
            {textMode ? (file.type === "pptx" ? "Show slides" : "Show pages") : "Show text"}
          </button>
        )}
        {/* The route answers with a signed URL that asks the browser to save the file under its own name. */}
        <a href={`${file.url}&download=1`} rel="noopener noreferrer" className="btn-secondary shrink-0 px-3.5 py-1.5 text-xs">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" />
          </svg>
          Download original
        </a>
      </div>

      <div id={`${tabsId}-panel`} role={files.length > 1 ? "tabpanel" : undefined} aria-labelledby={files.length > 1 ? `${tabsId}-tab-${index}` : undefined} className="min-h-0 flex-1">
        {imagePages ? (
          <ImagePages key="images" files={files} index={index} onIndexChange={setIndex} />
        ) : preview ? (
          <OfficeBody
            key={file.id}
            file={file}
            preview={preview}
            textMode={textMode}
            configured={previews.configured}
            isOwner={isOwner}
            onGenerate={() => previews.generate(file.id)}
            onShowText={() => setShowText((m) => ({ ...m, [file.id]: true }))}
          />
        ) : (
          <FileBody key={file.id} file={file} goTo={jump?.file === index ? jump : undefined} />
        )}
      </div>
    </div>
  );
}

/**
 * Current preview states of the material's Office files. Checks the server
 * once (to learn whether previews are set up) and then every few seconds while
 * any preview is being prepared.
 */
function usePreviews(materialId: string, files: MaterialFile[]) {
  const [states, setStates] = useState<Record<string, PreviewState>>({});
  const [configured, setConfigured] = useState<boolean | null>(null);
  const office = files.filter((f) => f.preview);
  const current = (f: MaterialFile) => states[f.id] ?? f.preview!;
  const pending = office.some((f) => current(f).status === "pending");
  const hasOffice = office.length > 0;

  useEffect(() => {
    if (!hasOffice) return;
    const controller = new AbortController();
    const check = async () => {
      const result = await fetchPreviewStates(materialId, controller.signal);
      if (!result || controller.signal.aborted) return;
      setConfigured(result.configured);
      setStates((s) => ({ ...s, ...result.files }));
    };
    void check();
    if (!pending) return () => controller.abort();
    const timer = setInterval(check, PREVIEW_POLL_MS);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [materialId, hasOffice, pending]);

  async function generate(fileId: string) {
    setStates((s) => ({ ...s, [fileId]: { status: "pending" } }));
    const state = await requestPreview(materialId, fileId);
    setStates((s) => ({ ...s, [fileId]: state }));
    if (state.status === "none") setConfigured(false);
  }

  return { states, configured, generate };
}

/** A PowerPoint or Word file: its PDF preview, or its text with a note about the preview. */
function OfficeBody({
  file,
  preview,
  textMode,
  configured,
  isOwner,
  onGenerate,
  onShowText,
}: {
  file: MaterialFile;
  preview: PreviewState;
  textMode: boolean;
  configured: boolean | null;
  isOwner: boolean;
  onGenerate: () => void;
  onShowText: () => void;
}) {
  if (preview.status === "ready" && !textMode) {
    return <PdfViewer url={`${file.url}&preview=1`} name={file.name} thumbnails={file.type === "pptx"} />;
  }
  const what = file.type === "pptx" ? "slides" : "pages";
  // Converting: wait for the real slides instead of showing the text (unless asked for it).
  if (preview.status === "pending" && !textMode) {
    return (
      <div role="status" className="grid h-full min-h-64 place-items-center bg-subtle px-6 py-10 text-center">
        <div className="max-w-xs space-y-3">
          <span aria-hidden="true" className="mx-auto block h-8 w-8 animate-spin rounded-full border-[3px] border-foreground border-t-transparent" />
          <p className="font-semibold">Loading the {what}…</p>
          <p className="text-sm text-muted">They&apos;re being prepared from the original file. This usually takes under a minute, and they&apos;ll open here by themselves.</p>
          <button type="button" onClick={onShowText} className="btn-ghost text-xs text-muted">
            Read the text meanwhile
          </button>
        </div>
      </div>
    );
  }
  let notice: ReactNode = null;
  if (preview.status === "pending") {
    notice = (
      <Notice tone="info" spinner>
        <strong className="font-semibold">Preparing preview…</strong> The {what} will appear here as they look in the original. Here&apos;s
        the text meanwhile.
      </Notice>
    );
  } else if (preview.status === "failed") {
    notice = (
      <Notice tone="danger" action={isOwner && configured !== false ? { label: "Retry", onClick: onGenerate } : undefined}>
        <strong className="font-semibold">The preview couldn&apos;t be made.</strong> {preview.error}
        {!isOwner && " The uploader can retry it."} Showing the extracted text instead.
      </Notice>
    );
  } else if (preview.status === "none" && (configured === false || preview.error)) {
    notice = (
      <Notice tone="info">
        {preview.error ?? "Slide and page previews aren't set up on this server yet, so the extracted text is shown instead."}
      </Notice>
    );
  } else if (preview.status === "none" && isOwner && configured) {
    notice = (
      <Notice tone="info" action={{ label: "Generate preview", onClick: onGenerate }}>
        This file was uploaded before previews existed. Generate a preview to see the {what} as they look in the original.
      </Notice>
    );
  }
  return (
    <div className="flex h-full min-h-0 flex-col">
      {notice}
      <div className="min-h-0 flex-1">
        <FileBody file={file} />
      </div>
    </div>
  );
}

function Notice({
  tone,
  spinner,
  action,
  children,
}: {
  tone: "info" | "danger";
  spinner?: boolean;
  action?: { label: string; onClick: () => void };
  children: ReactNode;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={`flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2.5 text-xs leading-relaxed sm:px-6 ${
        tone === "danger" ? "border-danger-border bg-danger-soft" : "border-border bg-subtle"
      }`}
    >
      {spinner && <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-foreground border-t-transparent" />}
      <p className="min-w-0 flex-1">{children}</p>
      {action && (
        <button type="button" onClick={action.onClick} className="btn-secondary shrink-0 px-3 py-1.5 text-xs">
          {action.label}
        </button>
      )}
    </div>
  );
}

function FileBody({ file, goTo }: { file: MaterialFile; goTo?: { page: number; at: number } }) {
  switch (file.type) {
    case "pdf":
      return <PdfViewer url={file.url} name={file.name} goTo={goTo} />;
    case "png":
    case "jpg":
      return <ImagePages files={[file]} index={0} onIndexChange={() => {}} />;
    case "md":
      return (
        <Scroll>
          <div className="max-w-[75ch] text-[0.95rem] leading-relaxed">
            <Markdown>{file.text}</Markdown>
          </div>
        </Scroll>
      );
    case "csv":
      return (
        <Scroll>
          <CsvTable text={file.text} />
        </Scroll>
      );
    case "txt":
      return (
        <Scroll>
          <pre className="max-w-[90ch] whitespace-pre-wrap break-words font-mono text-[0.85rem] leading-relaxed">{file.text || "This file is empty."}</pre>
        </Scroll>
      );
    default:
      return (
        <Scroll>
          {file.text.trim() ? (
            <DocumentText text={file.text} />
          ) : (
            <p className="text-sm text-muted">No text could be extracted from this file. Download the original to read it.</p>
          )}
        </Scroll>
      );
  }
}

const isImage = (file: MaterialFile) => file.type === "png" || file.type === "jpg";

/** A picture's shape until it has loaded. */
const UNLOADED_IMAGE: PageSize = { width: 900, height: 1200 };
const IMAGE_MARGIN = { x: 16, y: 20 };

/** Pictures as pages, each with the text found in it underneath. */
function ImagePages({ files, index, onIndexChange }: { files: MaterialFile[]; index: number; onIndexChange: (index: number) => void }) {
  const [sizes, setSizes] = useState<Record<string, PageSize>>({});

  return (
    <PageViewer
      name={files[index].name}
      count={files.length}
      page={index + 1}
      onPageChange={(n) => onIndexChange(n - 1)}
      sizeOf={(n) => sizes[files[n - 1].id] ?? UNLOADED_IMAGE}
      layoutKey={sizes}
      margin={IMAGE_MARGIN}
      maxFit={1}
      background="bg-card"
      renderPage={(n) => {
        const file = files[n - 1];
        return (
          // eslint-disable-next-line @next/next/no-img-element -- user uploads from Storage, any size
          <img
            src={file.url}
            alt={file.name}
            onLoad={(e) => {
              const { naturalWidth: width, naturalHeight: height } = e.currentTarget;
              if (width && height) setSizes((old) => (old[file.id] ? old : { ...old, [file.id]: { width, height } }));
            }}
            className="h-full w-full rounded-lg border border-border bg-paper"
          />
        );
      }}
      renderBelow={(n) => <ImageText text={files[n - 1].text} />}
    />
  );
}

function ImageText({ text }: { text: string }) {
  if (!text.trim()) return <p className="mt-4 text-sm text-muted">No text was read from this image.</p>;
  return (
    <section className="mt-6">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">Text found in the image</h3>
      <div className="mt-3">
        <DocumentText text={text} />
      </div>
    </section>
  );
}

function Scroll({ children }: { children: ReactNode }) {
  return <div className="h-full overflow-y-auto px-4 py-5 sm:px-6">{children}</div>;
}

/**
 * Extracted text laid out by section or slide ("## " headings), with tables
 * ("| a | b |" rows), lists and paragraphs.
 */
function DocumentText({ text }: { text: string }) {
  const sections = text.split(/\n(?=#{1,3} )/).map((s) => s.trim()).filter(Boolean);
  return (
    <div className="max-w-[80ch] space-y-4">
      {sections.map((section, i) => {
        const heading = section.match(/^#{1,3} (.+)/)?.[1];
        const body = heading ? section.slice(section.indexOf("\n") + 1 || section.length) : section;
        const slide = heading?.match(/^Slide (\d+)(?::\s*(.*))?$/);
        return (
          <section key={i} className={heading ? "rounded-2xl border border-border p-4 sm:p-5" : ""}>
            {heading && (
              <h3 className="font-semibold">
                {slide ? (
                  <>
                    <span className="mr-2 rounded-md bg-subtle px-1.5 py-0.5 text-xs font-semibold tabular-nums text-muted">Slide {slide[1]}</span>
                    {slide[2]}
                  </>
                ) : (
                  heading
                )}
              </h3>
            )}
            <div className={heading ? "mt-2 space-y-2.5 text-[0.95rem] leading-relaxed" : "space-y-2.5 text-[0.95rem] leading-relaxed"}>
              {blocks(body).map((block, j) => (
                <Block key={j} block={block} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

type TextBlock = { kind: "table"; rows: string[][] } | { kind: "list"; items: string[] } | { kind: "para"; text: string };

function blocks(body: string): TextBlock[] {
  const out: TextBlock[] = [];
  for (const raw of body.split("\n")) {
    const line = raw.trim();
    const last = out.at(-1);
    if (!line) {
      if (last?.kind === "para") out.push({ kind: "para", text: "" });
      continue;
    }
    if (/^\|.*\|$/.test(line)) {
      const cells = line.slice(1, -1).split("|").map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue; // markdown separator row
      if (last?.kind === "table") last.rows.push(cells);
      else out.push({ kind: "table", rows: [cells] });
    } else if (/^[-*•]\s+/.test(line)) {
      const item = line.replace(/^[-*•]\s+/, "");
      if (last?.kind === "list") last.items.push(item);
      else out.push({ kind: "list", items: [item] });
    } else if (last?.kind === "para" && last.text) {
      last.text += `\n${line}`;
    } else {
      out.push({ kind: "para", text: line });
    }
  }
  return out.filter((b) => b.kind !== "para" || b.text);
}

function Block({ block }: { block: TextBlock }) {
  if (block.kind === "list") {
    return (
      <ul className="list-disc space-y-1 pl-5">
        {block.items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    );
  }
  if (block.kind === "table") return <Table rows={block.rows} />;
  return <p className="whitespace-pre-line">{block.text}</p>;
}

function Table({ rows, header = true }: { rows: string[][]; header?: boolean }) {
  const width = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => Array.from({ length: width }, (_, i) => r[i] ?? "");
  const [head, ...rest] = header ? rows : [[], ...rows];
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full border-collapse text-left text-sm">
        {header && (
          <thead className="bg-subtle">
            <tr>
              {pad(head).map((c, i) => (
                <th key={i} scope="col" className="px-3 py-2 font-semibold">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rest.map((r, i) => (
            <tr key={i} className="border-t border-border align-top">
              {pad(r).map((c, j) => (
                <td key={j} className="px-3 py-2 tabular-nums">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const MAX_CSV_ROWS = 500;

function CsvTable({ text }: { text: string }) {
  const rows = parseCsv(text, MAX_CSV_ROWS + 1);
  if (!rows.length) return <p className="text-sm text-muted">This file is empty.</p>;
  return (
    <div className="space-y-2">
      <Table rows={rows.slice(0, MAX_CSV_ROWS + 1)} />
      {rows.length > MAX_CSV_ROWS + 1 || text.split("\n").length > MAX_CSV_ROWS + 1 ? (
        <p className="text-xs text-muted">Showing the first {MAX_CSV_ROWS} rows. Download the original for the rest.</p>
      ) : null}
    </div>
  );
}

/** CSV rows (quoted fields, escaped quotes and commas or semicolons as separators). */
export function parseCsv(text: string, maxRows = Infinity): string[][] {
  const firstLine = text.split("\n", 1)[0];
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : firstLine.includes("\t") && !firstLine.includes(",") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length && rows.length < maxRows; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === sep) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  if ((field || row.length) && rows.length < maxRows) {
    row.push(field);
    if (row.some((c) => c !== "")) rows.push(row);
  }
  return rows;
}
