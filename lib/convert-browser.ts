// Browser-only conversions: nothing leaves the user's device.
// Libraries are imported on demand so they only download when used.

import { FORMAT_INFO, type ConvertFormat } from "./convert-formats";

export interface BrowserResult {
  blob: Blob;
  /** Non-fatal note to show the user, e.g. characters that couldn't be kept. */
  warning?: string;
}

export async function convertInBrowser(file: File, from: ConvertFormat, to: ConvertFormat): Promise<BrowserResult> {
  const key = `${from}->${to}`;
  switch (key) {
    case "txt->pdf":
      return textToPdf(await file.text());
    case "png->pdf":
    case "jpg->pdf":
      return imageToPdf(file, from === "png" ? "png" : "jpg");
    case "pdf->txt":
      return pdfToText(file);
    case "docx->txt":
      return docxToText(file);
    default:
      throw new Error("That conversion doesn't run in the browser.");
  }
}

const A4 = { width: 595.28, height: 841.89 };

async function textToPdf(text: string): Promise<BrowserResult> {
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const size = 11;
  const lineHeight = size * 1.45;
  const margin = 56;
  const maxWidth = A4.width - margin * 2;

  // The built-in font only covers Western European characters; replace the rest.
  const supported = new Map<string, boolean>();
  let replaced = 0;
  const canDraw = (ch: string) => {
    if (!supported.has(ch)) {
      try {
        font.encodeText(ch);
        supported.set(ch, true);
      } catch {
        supported.set(ch, false);
      }
    }
    return supported.get(ch)!;
  };
  const clean = (line: string) =>
    [...line.replace(/\t/g, "    ")]
      .map((ch) => {
        if (canDraw(ch)) return ch;
        replaced++;
        return "?";
      })
      .join("");

  // Word-wrap each paragraph to the page width (long words are split).
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, "\n").split("\n")) {
    const words = clean(paragraph).split(" ");
    let line = "";
    for (let word of words) {
      while (font.widthOfTextAtSize(word, size) > maxWidth) {
        let cut = word.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(word.slice(0, cut), size) > maxWidth) cut--;
        if (line) {
          lines.push(line);
          line = "";
        }
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) line = candidate;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }

  const perPage = Math.floor((A4.height - margin * 2) / lineHeight);
  for (let i = 0; i < Math.max(lines.length, 1); i += perPage) {
    const page = doc.addPage([A4.width, A4.height]);
    lines.slice(i, i + perPage).forEach((line, j) => {
      page.drawText(line, { x: margin, y: A4.height - margin - size - j * lineHeight, size, font });
    });
  }

  const bytes = await doc.save();
  return {
    blob: new Blob([bytes as BlobPart], { type: FORMAT_INFO.pdf.mime }),
    warning: replaced
      ? `${replaced} character${replaced === 1 ? "" : "s"} (for example emoji or non-Latin letters) couldn't be shown in the PDF and were replaced with "?".`
      : undefined,
  };
}

async function imageToPdf(file: File, kind: "png" | "jpg"): Promise<BrowserResult> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const data = new Uint8Array(await file.arrayBuffer());
  const image = kind === "png" ? await doc.embedPng(data) : await doc.embedJpg(data);

  // A4, rotated to match the image, with the image scaled to fit inside the margins.
  const landscape = image.width > image.height;
  const pageW = landscape ? A4.height : A4.width;
  const pageH = landscape ? A4.width : A4.height;
  const margin = 24;
  const scale = Math.min((pageW - margin * 2) / image.width, (pageH - margin * 2) / image.height, 1);
  const w = image.width * scale;
  const h = image.height * scale;
  const page = doc.addPage([pageW, pageH]);
  page.drawImage(image, { x: (pageW - w) / 2, y: (pageH - h) / 2, width: w, height: h });

  const bytes = await doc.save();
  return { blob: new Blob([bytes as BlobPart], { type: FORMAT_INFO.pdf.mime }) };
}

async function pdfToText(file: File): Promise<BrowserResult> {
  const { extractPdfText } = await import("./pdf");
  const { text } = await extractPdfText(file, file.name);
  return {
    blob: new Blob([text], { type: "text/plain;charset=utf-8" }),
    warning: text.trim() ? undefined : "No text was found. This PDF may be a scanned image.",
  };
}

async function docxToText(file: File): Promise<BrowserResult> {
  const mammoth = (await import("mammoth")).default;
  const { value, messages } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return {
    blob: new Blob([value], { type: "text/plain;charset=utf-8" }),
    warning: !value.trim()
      ? "No text was found in this document."
      : messages.some((m) => m.type === "warning")
        ? "Some parts of the document (like images or embedded objects) were skipped."
        : undefined,
  };
}
