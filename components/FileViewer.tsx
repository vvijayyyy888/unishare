"use client";

import dynamic from "next/dynamic";
import { useId, useState, type ReactNode } from "react";
import { FILE_TYPE_INFO, formatBytes } from "@/lib/file-types";
import type { MaterialFile } from "@/lib/types";
import Markdown from "./Markdown";

// pdf.js is large; only load it when a PDF is shown.
const PdfViewer = dynamic(() => import("./PdfViewer"), {
  ssr: false,
  loading: () => <p className="p-6 text-sm text-muted">Loading the PDF viewer…</p>,
});

/** The material's files: tabs when there are several, and a viewer that suits each type. */
export default function FileViewer({ files, initialIndex = 0 }: { files: MaterialFile[]; initialIndex?: number }) {
  const [index, setIndex] = useState(() => Math.min(Math.max(initialIndex, 0), files.length - 1));
  const tabsId = useId();
  const file = files[index];

  return (
    <div className="flex h-full min-h-0 flex-col">
      {files.length > 1 && (
        <div role="tablist" aria-label="Files in this material" className="flex shrink-0 gap-1 overflow-x-auto border-b border-border px-2 py-2">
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
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold" title={file.name}>
            {file.name}
          </p>
          <p className="text-xs text-muted">
            {FILE_TYPE_INFO[file.type].label} · {formatBytes(file.sizeBytes)}
          </p>
        </div>
        {/* The route answers with a signed URL that asks the browser to save the file under its own name. */}
        <a href={`${file.url}&download=1`} rel="noopener noreferrer" className="btn-secondary shrink-0 px-3.5 py-1.5 text-xs">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" />
          </svg>
          Download original
        </a>
      </div>

      <div id={`${tabsId}-panel`} role={files.length > 1 ? "tabpanel" : undefined} aria-labelledby={files.length > 1 ? `${tabsId}-tab-${index}` : undefined} className="min-h-0 flex-1">
        <FileBody key={file.id} file={file} />
      </div>
    </div>
  );
}

function FileBody({ file }: { file: MaterialFile }) {
  switch (file.type) {
    case "pdf":
      return <PdfViewer url={file.url} name={file.name} />;
    case "png":
    case "jpg":
      return (
        <Scroll>
          {/* eslint-disable-next-line @next/next/no-img-element -- user uploads from Storage, any size */}
          <img src={file.url} alt={file.name} className="mx-auto max-w-full rounded-lg border border-border bg-white" />
          {file.text.trim() ? (
            <section className="mt-6">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">Text found in the image</h3>
              <div className="mt-3">
                <DocumentText text={file.text} />
              </div>
            </section>
          ) : (
            <p className="mt-4 text-sm text-muted">No text was read from this image.</p>
          )}
        </Scroll>
      );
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
