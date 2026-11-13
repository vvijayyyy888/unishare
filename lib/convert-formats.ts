// Shared by the /convert page and /api/convert. No secrets here.

export const CONVERT_FORMATS = ["pptx", "docx", "xlsx", "pdf", "txt", "png", "jpg"] as const;
export type ConvertFormat = (typeof CONVERT_FORMATS)[number];

export const MAX_CONVERT_BYTES = 25 * 1024 * 1024;
export const DAILY_SERVER_CONVERSIONS = 10;

/** Where a conversion runs: in the user's browser, or on our server via the provider. */
export type ConvertWhere = "browser" | "server";

export const FORMAT_INFO: Record<ConvertFormat, { label: string; mime: string; extensions: string[] }> = {
  pptx: {
    label: "PowerPoint (PPTX)",
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    extensions: ["pptx"],
  },
  docx: {
    label: "Word (DOCX)",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    extensions: ["docx"],
  },
  xlsx: {
    label: "Excel (XLSX)",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extensions: ["xlsx"],
  },
  pdf: { label: "PDF", mime: "application/pdf", extensions: ["pdf"] },
  txt: { label: "Plain text (TXT)", mime: "text/plain", extensions: ["txt"] },
  png: { label: "PNG image", mime: "image/png", extensions: ["png"] },
  jpg: { label: "JPG image", mime: "image/jpeg", extensions: ["jpg", "jpeg"] },
};

/** Valid targets for each source format. Easy ones run in the browser. */
export const CONVERSIONS: Record<ConvertFormat, { to: ConvertFormat; where: ConvertWhere }[]> = {
  pptx: [
    { to: "pdf", where: "server" },
    { to: "docx", where: "server" },
  ],
  docx: [
    { to: "pdf", where: "server" },
    { to: "txt", where: "browser" },
  ],
  xlsx: [{ to: "pdf", where: "server" }],
  pdf: [
    { to: "txt", where: "browser" },
    { to: "docx", where: "server" },
  ],
  txt: [
    { to: "pdf", where: "browser" },
    { to: "docx", where: "server" },
  ],
  png: [{ to: "pdf", where: "browser" }],
  jpg: [{ to: "pdf", where: "browser" }],
};

export const ACCEPT_ATTRIBUTE = CONVERT_FORMATS.flatMap((f) =>
  FORMAT_INFO[f].extensions.map((e) => `.${e}`),
).join(",");

export const SUPPORTED_LIST = "PPTX, DOCX, XLSX, PDF, TXT, PNG and JPG";

/** Detect the format from the file extension (".jpeg" counts as jpg). */
export function detectFormat(fileName: string): ConvertFormat | null {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return CONVERT_FORMATS.find((f) => FORMAT_INFO[f].extensions.includes(ext)) ?? null;
}

export function findConversion(from: ConvertFormat, to: string) {
  return CONVERSIONS[from].find((c) => c.to === to) ?? null;
}

export function outputFileName(inputName: string, to: ConvertFormat): string {
  const base = inputName.replace(/\.[^.]+$/, "") || "converted";
  return `${base}.${to}`;
}

/**
 * Check the file's first bytes match its extension, so a renamed file can't
 * pass as another type. Office formats are ZIP containers.
 */
export function contentMatchesFormat(format: ConvertFormat, head: Uint8Array): boolean {
  const starts = (...sig: number[]) => sig.every((b, i) => head[i] === b);
  switch (format) {
    case "pdf":
      return starts(0x25, 0x50, 0x44, 0x46); // %PDF
    case "png":
      return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "jpg":
      return starts(0xff, 0xd8, 0xff);
    case "pptx":
    case "docx":
    case "xlsx":
      return starts(0x50, 0x4b, 0x03, 0x04); // PK\x03\x04 (zip)
    case "txt":
      // Text files shouldn't contain NUL bytes.
      return !head.includes(0);
  }
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
