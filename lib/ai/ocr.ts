import "server-only";
import type { ProviderId } from "./config";
import { PROVIDER_SETTINGS } from "./config";
import { generate, type AiFile } from "./provider";

const NO_TEXT = "NO_TEXT_FOUND";

const OCR_PROMPT = [
  "You are an OCR engine for university study material. Transcribe the text in the attached image or scanned PDF.",
  "",
  "Rules:",
  "- Copy the text exactly as written, in reading order. Do not summarise, correct, translate or add anything.",
  "- Keep numbers, units, symbols, equations and code exactly as shown. Write equations in plain text, e.g. F = m × a.",
  "- Mark headings with \"## \" and keep bullet and numbered lists as lists.",
  "- Write tables as rows like: | cell | cell |",
  "- For a multi-page PDF, start each page with a line \"## Page N\".",
  "- For a diagram, chart or photo with little or no text, add one line: [Figure: short factual description, including any labels and values shown].",
  "- If a word is unreadable, write [unclear].",
  `- If there is no readable text at all, reply with exactly ${NO_TEXT}.`,
  "Reply with the transcription only, without any introduction.",
].join("\n");

/** The text in an image or scanned PDF, read by a vision-capable model. Empty when there is none. */
export async function recogniseText(provider: ProviderId, file: AiFile, fileName: string, signal?: AbortSignal): Promise<string> {
  const text = await generate({
    provider,
    signal,
    maxOutputTokens: PROVIDER_SETTINGS[provider].maxLongOutputTokens,
    // Reading a long scanned document can take a while.
    timeoutMs: 90_000,
    system: OCR_PROMPT,
    messages: [{ role: "user", content: `File: ${fileName}`, files: [file] }],
  });
  const cleaned = text.trim().replace(/^```(?:\w+)?\n([\s\S]*)\n```$/, "$1").trim();
  return cleaned === NO_TEXT || cleaned.includes(NO_TEXT) && cleaned.length < NO_TEXT.length + 20 ? "" : cleaned;
}
