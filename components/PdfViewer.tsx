"use client";

import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadPdfjs } from "@/lib/pdf";
import PageViewer, { ProgressBar, type PageSize } from "./PageViewer";

/** US Letter, until the first page says otherwise. */
const LETTER: PageSize = { width: 612, height: 792 };

/**
 * A PDF drawn with pdf.js, in the page-viewing modes of PageViewer. A transparent text layer over
 * each page keeps the text selectable (for copying and "Ask the tutor"). With `thumbnails`, a
 * narrow strip of page thumbnails sits on the left when the pane is wide enough (slide decks).
 * `goTo` shows a page (a tutor citation); its `at` changes with each request.
 */
export default function PdfViewer({
  url,
  name,
  thumbnails = false,
  goTo,
}: {
  url: string;
  name: string;
  thumbnails?: boolean;
  goTo?: { page: number; at: number };
}) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(goTo?.page ?? 1);
  const [wentTo, setWentTo] = useState(goTo?.at);
  if (goTo && goTo.at !== wentTo) {
    setWentTo(goTo.at);
    setPage(goTo.page);
  }
  // Each page's own size, learnt as pages come near; until then they're assumed to match the first.
  const [sizes, setSizes] = useState<ReadonlyMap<number, PageSize>>(() => new Map());
  const onSize = useCallback((n: number, size: PageSize) => setSizes((old) => (old.has(n) ? old : new Map(old).set(n, size))), []);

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
        const { width, height } = (await loaded.getPage(1)).getViewport({ scale: 1 });
        if (cancelled) return;
        setSizes(new Map([[1, { width, height }]]));
        setDoc(loaded);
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

  const pages = doc?.numPages ?? 0;
  if (pages && page > pages) setPage(pages);

  return (
    <PageViewer
      name={name}
      count={pages}
      page={page}
      onPageChange={setPage}
      sizeOf={(n) => sizes.get(n) ?? sizes.get(1) ?? LETTER}
      layoutKey={sizes}
      renderPage={(n, box) => doc && <PdfPage doc={doc} n={n} name={name} scale={box.scale} known={sizes.has(n)} onSize={onSize} />}
      aside={thumbnails && doc && pages > 1 && <ThumbnailStrip doc={doc} page={page} onSelect={setPage} />}
      busy={!error && !doc}
      message={error ? <p className="p-6 text-sm text-muted">{error} Use Download to open it on your device.</p> : undefined}
    />
  );
}

/** One page: the drawing, and its text layer for selecting. */
function PdfPage({
  doc,
  n,
  name,
  scale,
  known,
  onSize,
}: {
  doc: PDFDocumentProxy;
  n: number;
  name: string;
  scale: number;
  /** Whether this page's own size is known (the scale depends on it). */
  known: boolean;
  onSize: (n: number, size: PageSize) => void;
}) {
  const [drawn, setDrawn] = useState<number | null>(null); // the scale it was last drawn at
  const canvas = useRef<HTMLCanvasElement>(null);
  const textLayer = useRef<HTMLDivElement>(null);
  const pageWrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (known) return;
    let cancelled = false;
    doc.getPage(n).then(
      (pdfPage) => {
        const { width, height } = pdfPage.getViewport({ scale: 1 });
        if (!cancelled) onSize(n, { width, height });
      },
      () => {}, // the viewer closed
    );
    return () => {
      cancelled = true;
    };
  }, [doc, n, known, onSize]);

  // A page that scrolls far away is removed: give its canvas memory back at once.
  useEffect(() => {
    const c = canvas.current;
    return () => {
      if (c) c.width = c.height = 0;
    };
  }, []);

  // Draw the page and its text layer.
  useEffect(() => {
    if (!known) return;
    let cancelled = false;
    let task: RenderTask | undefined;
    let text: { cancel(): void } | undefined;
    (async () => {
      const pdfjs = await loadPdfjs();
      if (cancelled) return;
      let pdfPage;
      try {
        pdfPage = await doc.getPage(n);
      } catch {
        // The viewer closed (another file, "Show text", leaving the page) and its document was
        // destroyed while this page was being fetched: nothing left to draw.
        return;
      }
      // A page being removed loses its elements a moment before this effect is cancelled.
      const c = canvas.current;
      const wrap = pageWrap.current;
      const layerBox = textLayer.current;
      if (cancelled || !c || !wrap || !layerBox) return;
      const viewport = pdfPage.getViewport({ scale });
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      c.width = Math.floor(viewport.width * dpr);
      c.height = Math.floor(viewport.height * dpr);
      c.style.width = `${Math.floor(viewport.width)}px`;
      c.style.height = `${Math.floor(viewport.height)}px`;
      wrap.style.width = `${Math.floor(viewport.width)}px`;
      wrap.style.height = `${Math.floor(viewport.height)}px`;
      wrap.style.setProperty("--scale-factor", String(scale));
      wrap.style.setProperty("--total-scale-factor", String(scale));

      task = pdfPage.render({ canvas: c, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      layerBox.replaceChildren();
      const layer = new pdfjs.TextLayer({ textContentSource: pdfPage.streamTextContent(), container: layerBox, viewport });
      text = layer;
      try {
        await Promise.all([task.promise, layer.render()]);
      } catch {
        // A newer render replaced this one.
      }
      if (!cancelled) setDrawn(scale);
    })().catch((err) => {
      // Only expected once the viewer has closed; otherwise worth knowing about.
      if (!cancelled) console.error("[pdf] couldn't draw the page", err);
    });
    return () => {
      cancelled = true;
      task?.cancel();
      text?.cancel();
    };
  }, [doc, n, scale, known]);

  return (
    <div ref={pageWrap} className="pdf-page relative h-full w-full bg-paper shadow-sm">
      <canvas ref={canvas} aria-label={`${name}, page ${n}`} role="img" />
      <div ref={textLayer} className="textLayer" />
      {drawn !== scale && <ProgressBar />}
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
