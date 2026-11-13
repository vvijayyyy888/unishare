// Unpack a ZIP in the browser and list the supported files inside, with safety
// limits: file count, total size, zip-slip paths, zip bombs and nesting depth.

import type JSZip from "jszip";
import {
  checkFile,
  FILE_TYPE_INFO,
  FileProblem,
  fileTypeOf,
  formatBytes,
  isHiddenOrSystem,
  MAX_FILE_BYTES,
  type ContentFileType,
} from "./file-types";

export const ZIP_LIMITS = {
  /** Supported files taken from one upload (all nested ZIPs included). */
  maxFiles: 50,
  /** Total size after unpacking. */
  maxTotalBytes: 100 * 1024 * 1024,
  /** A ZIP inside the ZIP is opened; one inside that is not. */
  maxDepth: 1,
  /** Larger expansions than this look like a zip bomb (text compresses ~10×). */
  maxRatio: 100,
} as const;

export interface ZipFileEntry {
  /** Path inside the ZIP, e.g. "week1/slides.pptx" (nested ZIPs: "notes.zip/lecture.pdf"). */
  path: string;
  name: string;
  type: ContentFileType;
  size: number;
  blob: Blob;
}

export interface ZipScan {
  files: ZipFileEntry[];
  /** Files left out, with the reason. Hidden and system files are counted, not listed. */
  skipped: { path: string; reason: string }[];
  hiddenCount: number;
}

interface Budget {
  files: number;
  bytes: number;
}

interface StreamHelper {
  on(event: "data", fn: (chunk: Uint8Array) => void): StreamHelper;
  on(event: "error", fn: (err: Error) => void): StreamHelper;
  on(event: "end", fn: () => void): StreamHelper;
  pause(): StreamHelper;
  resume(): StreamHelper;
}

type EntryInternals = { _data?: { compressedSize?: number; uncompressedSize?: number }; unsafeOriginalName?: string };

export async function scanZip(zipFile: Blob, zipName: string, onProgress?: (done: number, total: number) => void): Promise<ZipScan> {
  const result: ZipScan = { files: [], skipped: [], hiddenCount: 0 };
  await scanInto(result, zipFile, zipName, "", 0, { files: 0, bytes: 0 }, onProgress);
  if (!result.files.length) {
    throw new FileProblem(
      result.skipped.length
        ? `"${zipName}" has no files we can use. ${result.skipped.slice(0, 3).map((s) => `${s.path}: ${s.reason}`).join(" ")}`
        : `"${zipName}" doesn't contain any supported files.`,
    );
  }
  result.files.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  return result;
}

async function scanInto(
  result: ZipScan,
  data: Blob,
  zipName: string,
  prefix: string,
  depth: number,
  budget: Budget,
  onProgress?: (done: number, total: number) => void,
) {
  const JSZipClass = (await import("jszip")).default;
  let zip: JSZip;
  try {
    zip = await JSZipClass.loadAsync(await data.arrayBuffer());
  } catch (err) {
    throw /encrypt/i.test(String(err))
      ? new FileProblem(`"${zipName}" is password-protected. Unzip it, then upload the files or a new ZIP without a password.`)
      : new FileProblem(`"${zipName}" couldn't be opened. It may be damaged or not a real ZIP file.`);
  }

  // Pass 1: decide what to take, using the sizes the ZIP declares (nothing is unpacked yet).
  const candidates: { entry: JSZip.JSZipObject; path: string; type: ContentFileType | "zip" }[] = [];
  let declaredTotal = 0;
  for (const entry of Object.values(zip.files)) {
    const internals = entry as unknown as EntryInternals;
    const rawName = (internals.unsafeOriginalName ?? entry.name).replace(/\\/g, "/");
    if (isUnsafePath(rawName)) {
      throw new FileProblem(`"${zipName}" contains an unsafe file path ("${rawName}"), so it wasn't opened. Re-create the ZIP from your files.`);
    }
    if (entry.dir) continue;
    const path = prefix + rawName;
    if (isHiddenOrSystem(rawName)) {
      result.hiddenCount++;
      continue;
    }

    const type = fileTypeOf(rawName);
    const declared = internals._data?.uncompressedSize ?? 0;
    const compressed = internals._data?.compressedSize ?? 0;
    if (!type) {
      result.skipped.push({ path, reason: "not a supported file type" });
      continue;
    }
    if (type === "zip" && depth >= ZIP_LIMITS.maxDepth) {
      result.skipped.push({ path, reason: "ZIPs nested more than one level deep aren't opened" });
      continue;
    }
    if (declared > MAX_FILE_BYTES) {
      result.skipped.push({ path, reason: `larger than ${formatBytes(MAX_FILE_BYTES)}` });
      continue;
    }
    if (compressed > 0 && declared > 1024 * 1024 && declared / compressed > ZIP_LIMITS.maxRatio) throw zipBomb(zipName);
    declaredTotal += declared;
    if (budget.bytes + declaredTotal > ZIP_LIMITS.maxTotalBytes) throw tooBig(zipName);
    candidates.push({ entry, path, type });
  }
  const contentFiles = candidates.filter((c) => c.type !== "zip").length;
  if (budget.files + contentFiles > ZIP_LIMITS.maxFiles) throw tooMany(zipName, budget.files + contentFiles);

  // Pass 2: unpack, counting the real bytes so a ZIP that lies about its sizes is still stopped.
  let done = 0;
  for (const { entry, path, type } of candidates) {
    const bytes = await inflateWithLimit(entry, zipName, budget);
    onProgress?.(++done, candidates.length);
    const name = path.split("/").pop() ?? path;
    const blob = new Blob([bytes as BlobPart], { type: FILE_TYPE_INFO[type].mime });

    if (type === "zip") {
      try {
        await scanInto(result, blob, name, `${path}/`, depth + 1, budget);
      } catch (err) {
        if (err instanceof FileProblem && /unsafe file path|zip bomb|limit/i.test(err.message)) throw err;
        result.skipped.push({ path, reason: err instanceof Error ? err.message : "couldn't be opened" });
      }
      continue;
    }
    try {
      checkFile(name, bytes.length, bytes.subarray(0, 8192));
    } catch (err) {
      result.skipped.push({ path, reason: err instanceof FileProblem ? stripName(err.message, name) : "couldn't be read" });
      continue;
    }
    if (++budget.files > ZIP_LIMITS.maxFiles) throw tooMany(zipName, budget.files);
    result.files.push({ path, name, type, size: bytes.length, blob });
  }
}

function inflateWithLimit(entry: JSZip.JSZipObject, zipName: string, budget: Budget): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let size = 0;
    // internalStream exists on every JSZip entry (lib/zipObject.js) but isn't in the type definitions.
    const stream = (entry as unknown as { internalStream(type: "uint8array"): StreamHelper }).internalStream("uint8array");
    stream
      .on("data", (chunk: Uint8Array) => {
        size += chunk.length;
        budget.bytes += chunk.length;
        if (size > MAX_FILE_BYTES || budget.bytes > ZIP_LIMITS.maxTotalBytes) {
          stream.pause();
          reject(size > MAX_FILE_BYTES ? zipBomb(zipName) : tooBig(zipName));
          return;
        }
        chunks.push(chunk);
      })
      .on("error", (err: Error) =>
        reject(
          /encrypt/i.test(String(err))
            ? new FileProblem(`"${zipName}" is password-protected. Unzip it and upload the files instead.`)
            : new FileProblem(`A file inside "${zipName}" is damaged and couldn't be unpacked.`),
        ),
      )
      .on("end", () => {
        const out = new Uint8Array(size);
        let offset = 0;
        for (const c of chunks) {
          out.set(c, offset);
          offset += c.length;
        }
        resolve(out);
      })
      .resume();
  });
}

/** Absolute paths, Windows drive paths and any ".." step could write outside a folder when unzipped (zip-slip). */
export function isUnsafePath(path: string): boolean {
  const p = path.replace(/\\/g, "/");
  return p.startsWith("/") || /^[a-zA-Z]:/.test(p) || p.split("/").some((part) => part === "..");
}

const zipBomb = (zipName: string) =>
  new FileProblem(`"${zipName}" expands to far more data than its size suggests (it looks like a zip bomb), so it was stopped.`);
const tooBig = (zipName: string) =>
  new FileProblem(`"${zipName}" unpacks to more than ${formatBytes(ZIP_LIMITS.maxTotalBytes)}. Split it into smaller ZIPs (limit reached).`);
const tooMany = (zipName: string, count: number) =>
  new FileProblem(`"${zipName}" has ${count} or more usable files; the limit is ${ZIP_LIMITS.maxFiles}. Split it into smaller ZIPs.`);
const stripName = (message: string, name: string) => message.replace(`"${name}" `, "").replace(/^./, (c) => c.toLowerCase());
