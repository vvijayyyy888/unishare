// Upload one file to Supabase Storage with real progress events. supabase-js's
// upload() uses fetch, which can't report upload progress, so this talks to the
// Storage endpoint directly with XHR, signed in as the current user.

import { BUCKET } from "./materials";
import { createClient } from "./supabase/client";
import { supabaseEnv } from "./supabase/env";

export class UploadError extends Error {
  /** "denied": refused by a Storage policy (permissions, or the daily upload limit). */
  constructor(
    message: string,
    public reason: "denied" | "other" = "other",
  ) {
    super(message);
    this.name = "UploadError";
  }
}

/** Files the signed-in user may still upload today (null if the limit isn't set up). */
export async function uploadsLeftToday(): Promise<number | null> {
  const { data, error } = await createClient().rpc("uploads_left_today");
  return error ? null : data;
}

export async function uploadToStorage(options: {
  path: string;
  file: Blob;
  contentType: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const { url, anonKey } = supabaseEnv();
  const { data } = await createClient().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new UploadError("Your session has ended. Log in again, then retry.");

  const endpoint = `${url}/storage/v1/object/${BUCKET}/${options.path.split("/").map(encodeURIComponent).join("/")}`;

  try {
    await send(endpoint, token, anonKey, options);
  } catch (err) {
    // A policy refusal is either missing permission or the daily limit: say which.
    if (err instanceof UploadError && err.reason === "denied" && (await uploadsLeftToday()) === 0) {
      throw new UploadError("You've reached today's upload limit. You can upload more files tomorrow (UTC).", "denied");
    }
    throw err;
  }
}

function send(
  endpoint: string,
  token: string,
  anonKey: string,
  options: { file: Blob; contentType: string; onProgress?: (fraction: number) => void; signal?: AbortSignal },
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", endpoint);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("apikey", anonKey);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.setRequestHeader("Content-Type", options.contentType);
    xhr.setRequestHeader("Cache-Control", "max-age=3600");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) options.onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      reject(storageError(xhr.status, xhr.responseText));
    };
    xhr.onerror = () => reject(new UploadError("The upload was interrupted. Check your connection and retry."));
    xhr.onabort = () => reject(options.signal?.reason ?? new DOMException("Cancelled", "AbortError"));
    if (options.signal?.aborted) return xhr.onabort?.(new ProgressEvent("abort"));
    options.signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(options.file);
  });
}

function storageError(status: number, body: string): UploadError {
  let message = "";
  try {
    const parsed = JSON.parse(body) as { message?: string; error?: string };
    message = parsed.message ?? parsed.error ?? "";
  } catch {
    message = body;
  }
  if (status === 413 || /maximum allowed size|too large/i.test(message)) {
    return new UploadError("The file is larger than Storage allows. Run supabase/migrations/add_material_files.sql to raise the limit to 25 MB.");
  }
  if (/mime type .* is not supported|invalid_mime_type/i.test(message)) {
    return new UploadError("This file type isn't enabled in Storage yet. Run supabase/migrations/add_material_files.sql.");
  }
  if (status === 401 || /jwt|token/i.test(message)) return new UploadError("Your session has ended. Log in again, then retry.");
  if (status === 403 || /row-level security|policy/i.test(message)) {
    return new UploadError("You don't have permission to upload here. Log out and back in.", "denied");
  }
  if (/duplicate|already exists/i.test(message)) return new UploadError("A file with this name is already stored. Retry to upload it again.");
  return new UploadError(message ? `Upload failed: ${message}` : `Upload failed (error ${status}). Please retry.`);
}
