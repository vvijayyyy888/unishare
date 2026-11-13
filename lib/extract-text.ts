// Text extraction for every supported upload type, in the browser.
// Images and scanned PDFs have no text to extract here: they come back with
// `needsOcr`, and the upload manager sends them to the OCR route.

import { FileProblem, type ContentFileType } from "./file-types";

export interface Extracted {
  text: string;
  needsOcr: boolean;
}

export async function extractText(
  file: Blob,
  name: string,
  type: ContentFileType,
  options: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
): Promise<Extracted> {
  switch (type) {
    case "pdf": {
      const { extractPdfText } = await import("./pdf");
      const pdf = await extractPdfText(file, name, {
        signal: options.signal,
        onProgress: (page, total) => options.onProgress?.(page / total),
      });
      return { text: pdf.scanned ? "" : pdf.text, needsOcr: pdf.scanned };
    }
    case "docx":
    case "pptx": {
      const { extractDocxText, extractPptxText } = await import("./extract-office");
      try {
        const data = await file.arrayBuffer();
        const text = type === "docx" ? await extractDocxText(data) : await extractPptxText(data);
        return { text, needsOcr: false };
      } catch {
        throw new FileProblem(`"${name}" couldn't be read. It may be damaged or password-protected.`);
      }
    }
    case "rtf":
      return { text: rtfToText(await file.text()), needsOcr: false };
    case "txt":
    case "md":
    case "csv":
      return { text: (await file.text()).replace(/^﻿/, ""), needsOcr: false };
    case "png":
    case "jpg":
      return { text: "", needsOcr: true };
  }
}

/** Groups whose content is formatting data, not document text. */
const SKIP_DESTINATIONS = new Set([
  "fonttbl", "colortbl", "stylesheet", "info", "pict", "object", "themedata", "colorschememapping",
  "latentstyles", "datastore", "xmlnstbl", "listtable", "listoverridetable", "rsidtbl", "generator",
  "header", "headerl", "headerr", "headerf", "footer", "footerl", "footerr", "footerf", "fldinst", "filetbl", "revtbl",
]);

/** Windows-1252 bytes 0x80–0x9F, which differ from Latin-1. */
const CP1252: Record<number, string> = {
  0x80: "€", 0x82: "‚", 0x83: "ƒ", 0x84: "„", 0x85: "…", 0x86: "†", 0x87: "‡", 0x88: "ˆ", 0x89: "‰", 0x8a: "Š",
  0x8b: "‹", 0x8c: "Œ", 0x8e: "Ž", 0x91: "‘", 0x92: "’", 0x93: "“", 0x94: "”", 0x95: "•", 0x96: "–", 0x97: "—",
  0x98: "˜", 0x99: "™", 0x9a: "š", 0x9b: "›", 0x9c: "œ", 0x9e: "ž", 0x9f: "Ÿ",
};

/** Plain text from RTF: control words, formatting groups and pictures removed; paragraphs, tabs and special characters kept. */
export function rtfToText(rtf: string): string {
  let out = "";
  const stack: { skip: boolean; uc: number }[] = [];
  let skip = false;
  let uc = 1; // characters to skip after a \uN escape
  let pendingSkip = 0;
  let i = 0;

  const emit = (text: string) => {
    if (skip) return;
    for (const ch of text) {
      if (pendingSkip > 0) {
        pendingSkip--;
        continue;
      }
      out += ch;
    }
  };

  while (i < rtf.length) {
    const ch = rtf[i];
    if (ch === "{") {
      stack.push({ skip, uc });
      i++;
      // {\* ...} marks an optional destination a reader may ignore.
      if (rtf.startsWith("\\*", i)) skip = true;
      continue;
    }
    if (ch === "}") {
      ({ skip, uc } = stack.pop() ?? { skip: false, uc: 1 });
      i++;
      continue;
    }
    if (ch === "\\") {
      const next = rtf[i + 1];
      if (next === "\\" || next === "{" || next === "}") {
        emit(next);
        i += 2;
        continue;
      }
      if (next === "'") {
        const code = parseInt(rtf.slice(i + 2, i + 4), 16);
        if (pendingSkip > 0) pendingSkip--;
        else if (!skip && !Number.isNaN(code)) out += CP1252[code] ?? String.fromCharCode(code);
        i += 4;
        continue;
      }
      if (next === "~" || next === "-" || next === "_" || next === "\n" || next === "\r") {
        // Non-breaking space, optional hyphen, non-breaking hyphen, escaped line break.
        emit(next === "~" ? " " : next === "_" ? "-" : next === "-" ? "" : "\n");
        i += 2;
      } else {
        const m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i, i + 40));
        if (!m) {
          i += 2;
          continue;
        }
        const [whole, word, arg] = m;
        i += whole.length;
        if (SKIP_DESTINATIONS.has(word)) skip = true;
        else if (word === "par" || word === "line" || word === "sect" || word === "page") emit("\n");
        else if (word === "row") emit("\n");
        else if (word === "cell") emit(" | ");
        else if (word === "tab") emit("\t");
        else if (word === "bullet") emit("•");
        else if (word === "emdash") emit("—");
        else if (word === "endash") emit("–");
        else if (word === "lquote") emit("‘");
        else if (word === "rquote") emit("’");
        else if (word === "ldblquote") emit("“");
        else if (word === "rdblquote") emit("”");
        else if (word === "uc" && arg) uc = Number(arg);
        else if (word === "u" && arg) {
          let code = Number(arg);
          if (code < 0) code += 65536;
          if (!skip) out += String.fromCharCode(code);
          pendingSkip = uc;
        }
      }
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      i++;
      continue;
    }
    emit(ch);
    i++;
  }
  return out
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
