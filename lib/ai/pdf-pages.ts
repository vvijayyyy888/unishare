import "server-only";
import { pageText } from "../pdf-text";

/** A very long book is read up to here (bounds time and memory). */
const MAX_PAGES = 3_000;

/** The text of each page of a PDF, put together as it was at upload. Reads text only: nothing is drawn. */
export async function readPdfPages(data: Uint8Array): Promise<string[]> {
  // The build for Node; kept out of the server bundle (next.config.ts, serverExternalPackages).
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // Its worker, imported here so it ships with the server: pdf.js would otherwise load it by a path made at run
  // time, which the build doesn't see. Once loaded, pdf.js uses it.
  // @ts-expect-error -- the worker has no type declarations
  await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  const task = pdfjs.getDocument({ data, verbosity: pdfjs.VerbosityLevel.ERRORS });
  try {
    const doc = await task.promise;
    const pages: string[] = [];
    for (let i = 1; i <= Math.min(doc.numPages, MAX_PAGES); i++) {
      const page = await doc.getPage(i);
      pages.push(pageText((await page.getTextContent()).items));
      page.cleanup();
    }
    return pages;
  } finally {
    await task.destroy();
  }
}
