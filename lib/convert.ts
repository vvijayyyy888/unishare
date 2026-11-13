import "server-only";
import { FORMAT_INFO, type ConvertFormat } from "./convert-formats";

// Server-side file conversion. The provider is CloudConvert today; to switch,
// replace the body of `convertOnServer` and keep its signature.
// The API key is read from process.env.CLOUDCONVERT_API_KEY (never NEXT_PUBLIC_).

const API = "https://api.cloudconvert.com/v2";
const SYNC_API = "https://sync.api.cloudconvert.com/v2";
const TIMEOUT_MS = 110_000;

export function isServerConversionConfigured(): boolean {
  return Boolean(process.env.CLOUDCONVERT_API_KEY);
}

/** An error with a message that is safe to show to the user, plus an HTTP status. */
export class ConversionError extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message);
  }
}

export interface ConvertInput {
  bytes: Uint8Array;
  fileName: string;
  from: ConvertFormat;
  to: ConvertFormat;
}

export interface ConvertOutput {
  bytes: ArrayBuffer;
  mime: string;
}

interface CloudConvertTask {
  name: string;
  operation: string;
  status: "waiting" | "processing" | "finished" | "error";
  message?: string | null;
  code?: string | null;
  result?: {
    form?: { url: string; parameters: Record<string, string | number> };
    files?: { filename: string; url: string }[];
  } | null;
}

interface CloudConvertJob {
  id: string;
  status: "waiting" | "processing" | "finished" | "error";
  tasks: CloudConvertTask[];
}

export async function convertOnServer(input: ConvertInput): Promise<ConvertOutput> {
  const key = process.env.CLOUDCONVERT_API_KEY;
  if (!key) throw new ConversionError("Server conversions aren't set up yet.", 503);

  const auth = { Authorization: `Bearer ${key}` };
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let jobId: string | null = null;

  try {
    // 1. Create the job: upload → convert (→ convert) → export.
    const created = await call<{ data: CloudConvertJob }>(`${API}/jobs`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ tasks: buildTasks(input), tag: "unishare" }),
      signal,
    });
    jobId = created.data.id;

    // 2. Upload the file to the import task's signed form. `file` must be the last field.
    const upload = created.data.tasks.find((t) => t.operation === "import/upload")?.result?.form;
    if (!upload) throw new ConversionError("The conversion service didn't accept the upload.");
    const form = new FormData();
    for (const [k, v] of Object.entries(upload.parameters)) form.append(k, String(v));
    form.append("file", new Blob([input.bytes as BlobPart]), input.fileName);
    const uploaded = await fetch(upload.url, { method: "POST", body: form, signal });
    if (!uploaded.ok) throw new ConversionError("Uploading to the conversion service failed.");

    // 3. Wait for the job to finish.
    const done = await call<{ data: CloudConvertJob }>(`${SYNC_API}/jobs/${jobId}`, { headers: auth, signal });
    if (done.data.status !== "finished") {
      const failed = done.data.tasks.find((t) => t.status === "error");
      console.error("[convert] job failed", { jobId, task: failed?.name, code: failed?.code, message: failed?.message });
      throw new ConversionError(
        failed?.code === "INVALID_CONVERSION_TYPE"
          ? "This conversion isn't supported for that file."
          : "The file couldn't be converted. It may be damaged, password-protected or empty.",
        422,
      );
    }

    // 4. Download the result.
    const fileUrl = done.data.tasks.find((t) => t.operation === "export/url")?.result?.files?.[0]?.url;
    if (!fileUrl) throw new ConversionError("The conversion finished but produced no file.");
    const result = await fetch(fileUrl, { signal });
    if (!result.ok) throw new ConversionError("Downloading the converted file failed.");
    return { bytes: await result.arrayBuffer(), mime: FORMAT_INFO[input.to].mime };
  } catch (err) {
    if (err instanceof ConversionError) throw err;
    if (err instanceof DOMException && err.name === "TimeoutError")
      throw new ConversionError("The conversion took too long. Try a smaller file.", 504);
    console.error("[convert] unexpected error", err);
    throw new ConversionError("The conversion service is unavailable. Please try again later.");
  } finally {
    // Don't keep the user's files on the provider: delete the job and its files now.
    if (jobId) {
      fetch(`${API}/jobs/${jobId}`, { method: "DELETE", headers: auth }).catch((e) =>
        console.warn("[convert] could not delete job", jobId, e),
      );
    }
  }
}

function buildTasks({ from, to }: ConvertInput) {
  const tasks: Record<string, Record<string, unknown>> = {
    upload: { operation: "import/upload" },
  };
  // CloudConvert has no direct PPTX → DOCX; go through PDF in the same job.
  if (from === "pptx" && to === "docx") {
    tasks["to-pdf"] = { operation: "convert", input: "upload", input_format: "pptx", output_format: "pdf" };
    tasks["convert"] = { operation: "convert", input: "to-pdf", input_format: "pdf", output_format: "docx" };
  } else {
    tasks["convert"] = { operation: "convert", input: "upload", input_format: from, output_format: to };
  }
  tasks["export"] = { operation: "export/url", input: "convert" };
  return tasks;
}

async function call<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (res.ok) return (await res.json()) as T;

  const body = await res.text().catch(() => "");
  console.error("[convert] provider error", res.status, body.slice(0, 500));
  if (res.status === 401 || res.status === 403)
    throw new ConversionError("The conversion service rejected our API key. Check CLOUDCONVERT_API_KEY.", 503);
  if (res.status === 402)
    throw new ConversionError("The conversion service has run out of credits. Please try again later.", 503);
  if (res.status === 429) throw new ConversionError("The conversion service is busy. Please try again shortly.", 503);
  if (res.status === 422) throw new ConversionError("This conversion isn't supported for that file.", 422);
  throw new ConversionError("The conversion service is unavailable. Please try again later.");
}
