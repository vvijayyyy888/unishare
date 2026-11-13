// Browser-only: PDF text and page rendering with pdf.js. Loaded on demand so
// the ~1 MB library only downloads when someone uploads or views a PDF.

import { FileProblem } from "./file-types";

export async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  return pdfjs;
}

/** Below this many letters/digits per page on average, a PDF is treated as scanned (images of text). */
const SCANNED_CHARS_PER_PAGE = 40;

export interface PdfText {
  text: string;
  pages: number;
  /** Little or no selectable text: needs OCR. */
  scanned: boolean;
}

export async function extractPdfText(
  file: Blob,
  name: string,
  options: { onProgress?: (page: number, total: number) => void; signal?: AbortSignal } = {},
): Promise<PdfText> {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  let doc;
  try {
    doc = await task.promise;
  } catch (err) {
    await task.destroy();
    if (err instanceof Error && err.name === "PasswordException") {
      throw new FileProblem(`"${name}" is password-protected. Remove the password and upload it again.`);
    }
    throw new FileProblem(`"${name}" couldn't be read. The PDF may be damaged.`);
  }
  try {
    const pages: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      if (options.signal?.aborted) throw options.signal.reason;
      options.onProgress?.(i, doc.numPages);
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : " ") : ""))
        .join("")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/[ \t]{2,}/g, " ")
        .trim();
      pages.push(text);
      page.cleanup();
    }
    const text = pages.join("\n\n").trim();
    const meaningful = text.replace(/[^\p{L}\p{N}]/gu, "").length;
    return { text, pages: doc.numPages, scanned: meaningful < SCANNED_CHARS_PER_PAGE * doc.numPages };
  } finally {
    await task.destroy();
  }
}
