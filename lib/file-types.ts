// Supported upload types, and checks that a file really is what its name says.
// Shared by the upload form, the ZIP scanner and the material viewer.

export type FileType = "pdf" | "docx" | "pptx" | "txt" | "md" | "csv" | "rtf" | "png" | "jpg" | "zip";
/** Types a material can be made of (a ZIP is unpacked into these). */
export type ContentFileType = Exclude<FileType, "zip">;

export type FileKind = "pdf" | "office" | "text" | "image" | "zip";

export const FILE_TYPE_INFO: Record<FileType, { label: string; mime: string; kind: FileKind; extensions: string[] }> = {
  pdf: { label: "PDF", mime: "application/pdf", kind: "pdf", extensions: ["pdf"] },
  docx: { label: "Word", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", kind: "office", extensions: ["docx"] },
  pptx: { label: "PowerPoint", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", kind: "office", extensions: ["pptx"] },
  txt: { label: "Text", mime: "text/plain", kind: "text", extensions: ["txt"] },
  md: { label: "Markdown", mime: "text/markdown", kind: "text", extensions: ["md", "markdown"] },
  csv: { label: "CSV", mime: "text/csv", kind: "text", extensions: ["csv"] },
  rtf: { label: "RTF", mime: "application/rtf", kind: "text", extensions: ["rtf"] },
  png: { label: "PNG image", mime: "image/png", kind: "image", extensions: ["png"] },
  jpg: { label: "JPEG image", mime: "image/jpeg", kind: "image", extensions: ["jpg", "jpeg"] },
  zip: { label: "ZIP", mime: "application/zip", kind: "zip", extensions: ["zip"] },
};

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const SUPPORTED_UPLOADS_LABEL = "PDF, Word, PowerPoint, TXT, MD, CSV, RTF, PNG, JPG or ZIP";
export const UPLOAD_ACCEPT = Object.values(FILE_TYPE_INFO)
  .flatMap((info) => [...info.extensions.map((e) => `.${e}`), info.mime])
  .join(",");

/** The type implied by a file name's extension, if supported. */
export function fileTypeOf(name: string): FileType | undefined {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return (Object.keys(FILE_TYPE_INFO) as FileType[]).find((t) => FILE_TYPE_INFO[t].extensions.includes(ext));
}

/** A problem with a file, in words a student can act on. */
export class FileProblem extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FileProblem";
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

const startsWith = (bytes: Uint8Array, sig: number[], offset = 0) => sig.every((b, i) => bytes[offset + i] === b);
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
const EMPTY_ZIP_SIGNATURE = [0x50, 0x4b, 0x05, 0x06];
/** Old Office binary files, and Office files protected with a password (stored encrypted in this container). */
const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

/**
 * Check a file's size and its first bytes against its extension. Throws
 * FileProblem with a friendly message for empty, too-large, renamed, damaged
 * or password-protected files. `head` is at least the first 8 KB.
 */
export function checkFile(name: string, size: number, head: Uint8Array): FileType {
  const type = fileTypeOf(name);
  if (!type) {
    const ext = name.split(".").pop()?.toLowerCase();
    if (ext === "doc" || ext === "ppt") {
      throw new FileProblem(`"${name}" is an old Office format. Open it and save it as .${ext}x first.`);
    }
    throw new FileProblem(`"${name}" isn't a supported file type. Use ${SUPPORTED_UPLOADS_LABEL}.`);
  }
  if (size === 0) throw new FileProblem(`"${name}" is empty.`);
  if (size > MAX_FILE_BYTES) {
    throw new FileProblem(`"${name}" is ${formatBytes(size)}. Each file can be at most ${formatBytes(MAX_FILE_BYTES)}.`);
  }

  const info = FILE_TYPE_INFO[type];
  const wrongContent = () =>
    new FileProblem(`"${name}" doesn't look like a real ${info.label} file. It may be renamed or damaged.`);

  switch (type) {
    case "pdf":
      // "%PDF" may follow a little junk at the start.
      if (!new TextDecoder("latin1").decode(head.subarray(0, 1024)).includes("%PDF")) throw wrongContent();
      break;
    case "docx":
    case "pptx":
      if (startsWith(head, OLE_SIGNATURE)) {
        throw new FileProblem(`"${name}" is password-protected (or saved in an old Office format). Remove the password and save it again.`);
      }
      if (!startsWith(head, ZIP_SIGNATURE)) throw wrongContent();
      break;
    case "zip":
      if (startsWith(head, EMPTY_ZIP_SIGNATURE)) throw new FileProblem(`"${name}" is an empty ZIP.`);
      if (!startsWith(head, ZIP_SIGNATURE)) throw wrongContent();
      break;
    case "png":
      if (!startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) throw wrongContent();
      break;
    case "jpg":
      if (!startsWith(head, [0xff, 0xd8, 0xff])) throw wrongContent();
      break;
    case "rtf":
      if (!new TextDecoder("latin1").decode(head.subarray(0, 16)).replace(/^﻿/, "").startsWith("{\\rtf")) throw wrongContent();
      break;
    default:
      // Text: no NUL bytes (binary files have them), and valid UTF-8.
      if (head.includes(0)) throw wrongContent();
      try {
        // A multi-byte character cut at the end of `head` is fine; only reject real errors earlier on.
        new TextDecoder("utf-8", { fatal: true }).decode(head.subarray(0, Math.max(0, head.length - 4)));
      } catch {
        throw new FileProblem(`"${name}" isn't plain UTF-8 text. Save it as UTF-8 and try again.`);
      }
  }
  return type;
}

/** The first bytes of a file, for checkFile. */
export async function readHead(file: Blob, bytes = 8192): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(0, bytes).arrayBuffer());
}

/** True for macOS/Windows metadata and hidden files that should never be treated as content. */
export function isHiddenOrSystem(path: string): boolean {
  const parts = path.split("/").filter(Boolean);
  const base = parts.at(-1) ?? "";
  return (
    parts.some((p) => p === "__MACOSX" || (p.startsWith(".") && p !== "." && p !== "..")) ||
    /^(thumbs\.db|desktop\.ini|\.ds_store)$/i.test(base) ||
    base.startsWith("~$")
  );
}
