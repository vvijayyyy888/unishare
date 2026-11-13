// Building an upload batch from picked or dropped files (and folders, and ZIPs):
// type checks per file, duplicates skipped, and the batch limits applied.

import {
  checkFile,
  FileProblem,
  formatBytes,
  isHiddenOrSystem,
  readHead,
  type ContentFileType,
} from "./file-types";

export const BATCH_LIMITS = {
  maxFiles: 20,
  maxTotalBytes: 150 * 1024 * 1024,
} as const;

export interface BatchItem {
  id: string;
  /** Display name; files from a ZIP or folder keep their path ("week1/slides.pptx"). */
  name: string;
  size: number;
  /** Null when the file can't be uploaded (see `error`). */
  type: ContentFileType | null;
  blob: Blob | null;
  /** Why this file will be skipped. Other files are not affected. */
  error?: string;
  /** For "each file as its own material": editable title and optional overrides. */
  title: string;
  /** Set when the file came out of a ZIP. */
  zipName?: string;
}

export interface IncomingFile {
  file: File;
  /** Path relative to a dropped folder, or just the name. */
  path: string;
}

export const titleFromFileName = (name: string) =>
  (name.split("/").pop() ?? name)
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);

const usable = (items: BatchItem[]) => items.filter((i) => !i.error);

/**
 * Add files to a batch. Returns the new list and any notices (limits reached,
 * duplicates skipped, files left out of a ZIP). ZIPs are opened and their
 * supported files added one by one.
 */
export async function addToBatch(
  existing: BatchItem[],
  incoming: IncomingFile[],
  onProgress?: (message: string) => void,
): Promise<{ items: BatchItem[]; notices: string[] }> {
  const items = [...existing];
  const notices: string[] = [];
  const seen = new Set(items.map((i) => `${i.name.split("/").pop()}|${i.size}`));
  let duplicates = 0;
  let overCount = 0;
  let overSize = 0;

  const room = () => BATCH_LIMITS.maxFiles - usable(items).length;
  const bytes = () => usable(items).reduce((sum, i) => sum + i.size, 0);

  const add = (item: Omit<BatchItem, "id" | "title">) => {
    const key = `${item.name.split("/").pop()}|${item.size}`;
    if (seen.has(key)) {
      duplicates++;
      return;
    }
    if (!item.error) {
      if (room() <= 0) {
        overCount++;
        return;
      }
      if (bytes() + item.size > BATCH_LIMITS.maxTotalBytes) {
        overSize++;
        return;
      }
    }
    seen.add(key);
    items.push({ ...item, id: crypto.randomUUID(), title: titleFromFileName(item.name) });
  };

  for (const { file, path } of incoming) {
    if (isHiddenOrSystem(path)) continue;
    let type;
    try {
      type = checkFile(file.name, file.size, await readHead(file));
    } catch (err) {
      add({ name: path, size: file.size, type: null, blob: null, error: err instanceof FileProblem ? err.message : "This file couldn't be read." });
      continue;
    }
    if (type !== "zip") {
      add({ name: path, size: file.size, type, blob: file });
      continue;
    }
    try {
      onProgress?.(`Opening ${file.name}…`);
      const { scanZip } = await import("./zip-scan");
      const scan = await scanZip(file, file.name, (done, total) => onProgress?.(`Opening ${file.name}… ${done} of ${total}`));
      for (const f of scan.files) add({ name: `${file.name}/${f.path}`, size: f.size, type: f.type, blob: f.blob, zipName: file.name });
      if (scan.skipped.length) {
        notices.push(`${scan.skipped.length} file${scan.skipped.length === 1 ? "" : "s"} in ${file.name} left out: ${scan.skipped.slice(0, 3).map((s) => `${s.path} (${s.reason})`).join("; ")}${scan.skipped.length > 3 ? "…" : ""}.`);
      }
    } catch (err) {
      add({ name: path, size: file.size, type: null, blob: null, error: err instanceof FileProblem ? err.message : "This ZIP couldn't be opened." });
    }
  }

  if (duplicates) notices.push(`${duplicates} duplicate file${duplicates === 1 ? " was" : "s were"} skipped (same name and size).`);
  if (overCount) notices.push(`Only ${BATCH_LIMITS.maxFiles} files can be uploaded at once, so ${overCount} file${overCount === 1 ? " was" : "s were"} left out.`);
  if (overSize) {
    notices.push(`A batch can be at most ${formatBytes(BATCH_LIMITS.maxTotalBytes)} in total, so ${overSize} file${overSize === 1 ? " was" : "s were"} left out.`);
  }
  return { items, notices };
}

/** Every file in a drop, including the contents of dropped folders (read recursively). */
export async function filesFromDrop(dataTransfer: DataTransfer): Promise<IncomingFile[]> {
  const entries = [...dataTransfer.items]
    .filter((item) => item.kind === "file")
    .map((item) => item.webkitGetAsEntry?.())
    .filter((e): e is FileSystemEntry => !!e);
  // Browsers without the entries API: plain files only.
  if (!entries.length) return [...dataTransfer.files].map((file) => ({ file, path: file.name }));

  const out: IncomingFile[] = [];
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (out.length > 500) return; // a huge folder: the batch limit will cut it down anyway
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
      out.push({ file, path: prefix + file.name });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      // readEntries returns at most ~100 entries per call.
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
        if (!batch.length) break;
        for (const child of batch) await walk(child, `${prefix}${entry.name}/`);
      }
    }
  };
  for (const entry of entries) await walk(entry, "");
  return out;
}

export function batchSummary(items: BatchItem[]) {
  const ok = usable(items);
  return { count: ok.length, bytes: ok.reduce((sum, i) => sum + i.size, 0), errors: items.length - ok.length };
}

