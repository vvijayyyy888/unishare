// How a PDF page's text is put together from pdf.js's pieces: the same in the browser (at upload, lib/pdf.ts)
// and on the server (splitting a long PDF for the tutor, lib/ai/pdf-pages.ts), so the two texts match.

export function pageText(items: readonly object[]): string {
  return items
    .map((item) => ("str" in item ? (item as { str: string }).str + ((item as { hasEOL?: boolean }).hasEOL ? "\n" : " ") : ""))
    .join("")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}
