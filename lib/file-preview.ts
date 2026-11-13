// PDF previews of Office files (shared by the server routes, the upload panel
// and the material viewer). No secrets here.

import type { ContentFileType } from "./file-types";

/** File types the server converts to a PDF preview. */
export const PREVIEW_TYPES = ["pptx", "docx"] as const satisfies readonly ContentFileType[];
export type PreviewType = (typeof PREVIEW_TYPES)[number];

export const hasPreview = (type: string): type is PreviewType => (PREVIEW_TYPES as readonly string[]).includes(type);

/**
 * "none": no preview yet (an older upload, or previews weren't set up then).
 * "pending": being converted. "ready": the PDF can be shown. "failed": see the error.
 */
export type PreviewStatus = "none" | "pending" | "ready" | "failed";

export interface PreviewState {
  status: PreviewStatus;
  /** Why it failed (or, with "none", why there's no preview), in words the student can act on. */
  error?: string;
}

/** A conversion still "pending" after this long was cut off (a server restart, a timeout). */
export const PREVIEW_STALE_MS = 10 * 60 * 1000;

export const STALE_PREVIEW_MESSAGE = "Preparing the preview was interrupted.";

/** The state to show for a stored row, treating a long-stuck "pending" as failed. */
export function previewStateOf(row: {
  preview_status: string | null;
  preview_error: string | null;
  preview_updated_at: string | null;
}): PreviewState {
  switch (row.preview_status) {
    case "ready":
      return { status: "ready" };
    case "failed":
      return { status: "failed", error: row.preview_error ?? "The preview couldn't be made." };
    case "pending": {
      const since = row.preview_updated_at ? Date.parse(row.preview_updated_at) : 0;
      return Date.now() - since > PREVIEW_STALE_MS ? { status: "failed", error: STALE_PREVIEW_MESSAGE } : { status: "pending" };
    }
    default:
      return { status: "none" };
  }
}

/** Where a file's preview is stored: next to the original, in the uploader's folder. */
export function previewPathFor(filePath: string): string {
  return `${filePath}.preview.pdf`;
}

/** Client helpers: ask the server to make a preview, and read the current states. */
export const previewApi = (materialId: string) => `/api/materials/${materialId}/preview`;

export interface PreviewStatusResponse {
  /** False when CLOUDCONVERT_API_KEY (or the service role key) isn't set on the server. */
  configured: boolean;
  files: Record<string, PreviewState>;
}

export async function requestPreview(materialId: string, fileId: string): Promise<PreviewState> {
  try {
    const res = await fetch(previewApi(materialId), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fileId }),
    });
    const data = (await res.json().catch(() => null)) as (PreviewState & { error?: string }) | null;
    // 503: previews aren't set up on this server (or the database needs its migration).
    if (res.status === 503) return { status: "none", error: data?.error ?? "Previews aren't available right now." };
    if (!res.ok) return { status: "failed", error: data?.error ?? "The preview couldn't be started." };
    return data?.status ? { status: data.status, error: data.error } : { status: "pending" };
  } catch {
    return { status: "failed", error: "The server couldn't be reached to start the preview." };
  }
}

export async function fetchPreviewStates(materialId: string, signal?: AbortSignal): Promise<PreviewStatusResponse | null> {
  try {
    const res = await fetch(previewApi(materialId), { cache: "no-store", signal });
    if (!res.ok) return null;
    return (await res.json()) as PreviewStatusResponse;
  } catch {
    return null;
  }
}
