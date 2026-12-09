"use client";

import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useId, useRef, useState } from "react";
import { loadPdfjs } from "@/lib/pdf";

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

/**
 * One PDF page at a time, drawn with pdf.js, with page navigation and zoom.
 * A transparent text layer over the page keeps the text selectable (for
 * copying and "Ask the tutor"). With `thumbnails`, a narrow strip of page
 * thumbnails sits on the left when the pane is wide enough (slide decks).
 */
export default function PdfViewer({ url, name, thumbnails = false }: { url: string; name: string; thumbnails?: boolean }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [zoom, setZoom] = useState(1); // 1 = fit the pane's width
  const [width, setWidth] = useState(0);
  const [rendering, setRendering] = useState(true);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textLayer = useRef<HTMLDivElement>(null);
  const pageWrap = useRef<HTMLDivElement>(null);
  const pageInputId = useId();

  // Load the document.
  useEffect(() => {
    let cancelled = false;
    let destroy: (() => Promise<void>) | undefined;
    // Each file gets its own viewer (keyed by file), so there's no earlier document to reset.
    (async () => {
      try {
        const pdfjs = await loadPdfjs();
        // The URL redirects to a short-lived signed link, so load the whole file in one
        // request instead of fetching byte ranges later (after the link may have expired).
        const task = pdfjs.getDocument({ url, disableRange: true });
        destroy = () => task.destroy();
        const loaded = await task.promise;
        if (!cancelled) setDoc(loaded);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error && err.name === "PasswordException" ? "This PDF is password-protected." : "This PDF couldn't be displayed.");
        }
      }
    })();
    return () => {
      cancelled = true;
      // The document is closed below: drawing must not use it any more.
      setDoc(null);
      void destroy?.();
    };
  }, [url]);

  // Follow the pane's width, so "fit width" stays fitted when the divider moves or a sidebar
  // opens or closes. The first size is used at once; later changes wait until resizing stops,
  // so the page isn't redrawn on every frame of a slide or drag (the document stays loaded).
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let first = true;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.floor(entry.contentRect.width);
      clearTimeout(timer);
      if (first) {
        first = false;
        setWidth(next);
      } else timer = setTimeout(() => setWidth(next), 150);
    });
    observer.observe(el);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  // Draw the current page and its text layer.
  useEffect(() => {
    if (!doc || !width || !canvas.current || !textLayer.current || !pageWrap.current) return;
    let cancelled = false;
    let task: RenderTask | undefined;
    let text: { cancel(): void } | undefined;
    setRendering(true);
    (async () => {
      const pdfjs = await loadPdfjs();
      if (cancelled) return;
      let pdfPage;
      try {
        pdfPage = await doc.getPage(page);
      } catch {
        // The viewer closed (another file, "Show text", leaving the page) and its document was
        // destroyed while this page was being fetched: nothing left to draw.
        return;
      }
      if (cancelled) return;
      const base = pdfPage.getViewport({ scale: 1 });
      const scale = ((width - 2) / base.width) * zoom;
      const viewport = pdfPage.getViewport({ scale });
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const c = canvas.current!;
      c.width = Math.floor(viewport.width * dpr);
      c.height = Math.floor(viewport.height * dpr);
      c.style.width = `${Math.floor(viewport.width)}px`;
      c.style.height = `${Math.floor(viewport.height)}px`;
      pageWrap.current!.style.width = `${Math.floor(viewport.width)}px`;
      pageWrap.current!.style.height = `${Math.floor(viewport.height)}px`;
      pageWrap.current!.style.setProperty("--scale-factor", String(scale));
      pageWrap.current!.style.setProperty("--total-scale-factor", String(scale));

      task = pdfPage.render({ canvas: c, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      textLayer.current!.replaceChildren();
      const layer = new pdfjs.TextLayer({ textContentSource: pdfPage.streamTextContent(), container: textLayer.current!, viewport });
      text = layer;
      try {
        await Promise.all([task.promise, layer.render()]);
      } catch {
        // A newer render replaced this one.
      }
      if (!cancelled) setRendering(false);
    })().catch((err) => {
      // Only expected once the viewer has closed; otherwise worth knowing about.
      if (!cancelled) console.error("[pdf] couldn't draw the page", err);
    });
    return () => {
      cancelled = true;
      task?.cancel();
      text?.cancel();
    };
  }, [doc, page, zoom, width]);

  const pages = doc?.numPages ?? 0;
  const go = (n: number) => {
    const next = Math.min(Math.max(1, n), pages || 1);
    setPage(next);
    setPageInput(String(next));
  };
  const zoomIndex = ZOOMS.indexOf(zoom);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-1 border-b border-border px-2 py-1.5 text-sm">
        <ToolbarButton label="Previous page" onClick={() => go(page - 1)} disabled={page <= 1}>
          <path d="m15 6-6 6 6 6" />
        </ToolbarButton>
        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            go(Number(pageInput) || page);
          }}
        >
          <label htmlFor={pageInputId} className="sr-only">
            Page number
          </label>
          <input
            id={pageInputId}
            inputMode="numeric"
            value={pageInput}
            onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ""))}
            onBlur={() => go(Number(pageInput) || page)}
            className="h-8 w-12 rounded-lg border border-field-border bg-field text-center tabular-nums"
          />
          <span className="text-muted tabular-nums">/ {pages || "…"}</span>
        </form>
        <ToolbarButton label="Next page" onClick={() => go(page + 1)} disabled={!pages || page >= pages}>
          <path d="m9 6 6 6-6 6" />
        </ToolbarButton>
        <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />
        <ToolbarButton label="Zoom out" onClick={() => setZoom(ZOOMS[Math.max(0, zoomIndex - 1)])} disabled={zoomIndex <= 0}>
          <path d="M5 12h14" />
        </ToolbarButton>
        <button
          type="button"
          onClick={() => setZoom(1)}
          className="h-8 min-w-14 rounded-lg px-2 text-xs font-semibold tabular-nums hover:bg-subtle"
          title="Fit to width"
        >
          {zoom === 1 ? "Fit" : `${Math.round(zoom * 100)}%`}
        </button>
        <ToolbarButton label="Zoom in" onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, zoomIndex + 1)])} disabled={zoomIndex >= ZOOMS.length - 1}>
          <path d="M5 12h14M12 5v14" />
        </ToolbarButton>
        <span className="sr-only" role="status">
          {pages ? `${name}, page ${page} of ${pages}` : ""}
        </span>
      </div>

      <div className="@container flex min-h-0 flex-1">
      {thumbnails && doc && pages > 1 && <ThumbnailStrip doc={doc} page={page} onSelect={go} />}
      <div ref={frame} className="relative min-h-0 min-w-0 flex-1 overflow-auto bg-subtle p-0">
        {error ? (
          <p className="p-6 text-sm text-muted">{error} Use Download to open it on your device.</p>
        ) : (
          <div className="flex min-w-fit justify-center p-0">
            <div ref={pageWrap} className="pdf-page relative bg-paper shadow-sm">
              <canvas ref={canvas} aria-label={`${name}, page ${page}`} role="img" />
              <div ref={textLayer} className="textLayer" />
            </div>
          </div>
        )}
        {!error && (!doc || rendering) && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1 overflow-hidden">
            <div className="progress-indeterminate h-full w-1/3 bg-foreground" />
          </div>
        )}
      </div>
      </div>
    </div>
  );
}

const THUMB_WIDTH = 88;

/** Page thumbnails, drawn only when scrolled into view. Hidden in narrow panes (phones, a narrow split). */
function ThumbnailStrip({ doc, page, onSelect }: { doc: PDFDocumentProxy; page: number; onSelect: (n: number) => void }) {
  const [root, setRoot] = useState<HTMLElement | null>(null);

  // Keep the current page's thumbnail in view (scrolling only the strip, never the page).
  useEffect(() => {
    const el = root?.querySelector<HTMLElement>(`[data-page="${page}"]`);
    if (!root || !el) return;
    const top = el.offsetTop; // the strip is `relative`, so this is measured from its top
    if (top < root.scrollTop) root.scrollTo({ top: top - 8 });
    else if (top + el.offsetHeight > root.scrollTop + root.clientHeight) root.scrollTo({ top: top + el.offsetHeight - root.clientHeight + 8 });
  }, [root, page]);

  return (
    <nav
      ref={setRoot}
      aria-label="Pages"
      className="relative hidden w-28 shrink-0 flex-col gap-2 overflow-y-auto border-r border-border bg-card p-2 @lg:flex"
    >
      {Array.from({ length: doc.numPages }, (_, i) => (
        <Thumbnail key={i} doc={doc} n={i + 1} active={page === i + 1} root={root} onSelect={onSelect} />
      ))}
    </nav>
  );
}

function Thumbnail({
  doc,
  n,
  active,
  root,
  onSelect,
}: {
  doc: PDFDocumentProxy;
  n: number;
  active: boolean;
  root: HTMLElement | null;
  onSelect: (n: number) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const el = button.current;
    if (!el || !root || visible) return;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setVisible(true), { root, rootMargin: "200px 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [root, visible]);

  useEffect(() => {
    if (!visible || drawn || !canvas.current) return;
    let cancelled = false;
    let task: RenderTask | undefined;
    (async () => {
      try {
        const pdfPage = await doc.getPage(n);
        if (cancelled) return;
        const base = pdfPage.getViewport({ scale: 1 });
        const viewport = pdfPage.getViewport({ scale: THUMB_WIDTH / base.width });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const c = canvas.current!;
        c.width = Math.floor(viewport.width * dpr);
        c.height = Math.floor(viewport.height * dpr);
        c.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
        task = pdfPage.render({ canvas: c, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
        await task.promise;
        if (!cancelled) setDrawn(true);
      } catch {
        // Cancelled, or the document was closed.
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [visible, drawn, doc, n]);

  return (
    <button
      ref={button}
      type="button"
      data-page={n}
      onClick={() => onSelect(n)}
      aria-label={`Page ${n}`}
      aria-current={active ? "page" : undefined}
      className={`group shrink-0 rounded-md p-1 text-center ${active ? "bg-primary text-on-primary" : "text-muted hover:bg-subtle"}`}
    >
      <canvas ref={canvas} className="block w-full rounded-sm bg-paper shadow-sm" style={{ aspectRatio: "4 / 3" }} />
      <span className="mt-0.5 block text-[0.65rem] font-semibold tabular-nums">{n}</span>
    </button>
  );
}

function ToolbarButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="grid h-8 w-8 place-items-center rounded-lg hover:bg-subtle disabled:opacity-35"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </button>
  );
}
