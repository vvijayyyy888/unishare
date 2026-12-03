import "server-only";
import { DEFAULT_SUMMARY_STYLE, type SummaryStyle } from "../study-options";
import { cleanExtractedText } from "../clean-text";
import { BUCKET } from "../materials";
import type { createClient } from "../supabase/server";
import type { Material } from "../types";
import { PROVIDER_SETTINGS, SUMMARY_SETTINGS, type ProviderId } from "./config";
import { chunkForMap } from "./context";
import { AiError } from "./errors";
import { generateJson, streamJson } from "./json";
import type { AiFile, AiMessage } from "./provider";
import { PROMPTS } from "./prompts";
import { studyNotesSchema, studySummarySchema, type StudySummary } from "./schemas";
import type { StepTimer } from "./timing";
import type { ToolContext } from "./tools";

/** Below this much extracted text, a PDF is treated as scanned (images only). */
const MIN_REAL_TEXT = 200;

/**
 * What the summary is doing, for the live progress line, and the summary as it is written: each
 * piece of the model's JSON as it arrives (the page parses what it has so far).
 */
export type SummaryEvent =
  | { type: "progress"; stage: "reading" | "sections" | "writing" | "waiting"; message: string; done?: number; total?: number }
  | { type: "text"; text: string };

/**
 * The original PDF, for providers that read files: the model then also sees
 * tables, figures, equations and scanned pages that text extraction loses.
 * Null when the file isn't a PDF, is too large, or the provider reads text only.
 */
export async function loadPdfForAi(
  supabase: Awaited<ReturnType<typeof createClient>>,
  material: Material,
  provider: ProviderId,
): Promise<AiFile | null> {
  const limit = PROVIDER_SETTINGS[provider].maxFileBytes;
  if (material.fileType !== "pdf" || !limit || material.sizeBytes > limit) return null;
  const { data, error } = await supabase.storage.from(BUCKET).download(material.filePath);
  if (error || !data) {
    console.warn("[ai] couldn't download the PDF; using its extracted text instead", error);
    return null;
  }
  return { mimeType: "application/pdf", data: Buffer.from(await data.arrayBuffer()).toString("base64") };
}

/** True when the summary should read the PDF file itself rather than its extracted text. */
export function shouldReadPdfFile(material: Material, extractedText: string): boolean {
  if (material.fileType !== "pdf") return false;
  const scanned = extractedText.trim().length < MIN_REAL_TEXT;
  return scanned || SUMMARY_SETTINGS.pdfInput === "always";
}

/**
 * The structured study summary of a material.
 *   - Short documents: one request to the quality model, streamed as it is written.
 *   - Long documents: notes on each section with the fast model (a few at a time),
 *     then one streamed request to the quality model that combines them.
 *   - Scanned PDFs: the file itself, so the model can read the page images.
 */
export async function studySummary(
  ctx: ToolContext,
  pdf: AiFile | null,
  extractedText: string,
  { timer, onEvent, style = DEFAULT_SUMMARY_STYLE }: { timer?: StepTimer; onEvent?: (event: SummaryEvent) => void; style?: SummaryStyle } = {},
): Promise<StudySummary> {
  const settings = PROVIDER_SETTINGS[ctx.provider];
  const t = <T,>(step: string, fn: () => Promise<T> | T) => (timer ? timer.time(step, fn) : Promise.resolve(fn()));
  const emit = (event: SummaryEvent) => onEvent?.(event);
  emit({ type: "progress", stage: "reading", message: "Reading the document…" });

  const text = await t("clean text", () => compactForAi(cleanExtractedText(ctx.materialText)));
  const hasRealText = extractedText.trim().length >= MIN_REAL_TEXT;
  const header = `Document title: ${ctx.materialTitle}`;
  const common = {
    provider: ctx.provider,
    signal: ctx.signal,
    // The provider's timeout covers the whole streamed answer, not just its start:
    // a detailed summary is much longer to write, so it gets more time.
    timeoutMs: style.length === "detailed" ? 180_000 : 90_000,
    onWait: ({ seconds }: { seconds: number }) =>
      emit({ type: "progress", stage: "waiting", message: `The AI is busy right now, trying again in ${seconds} s…` }),
  };
  // Whether any of the summary has been sent to the page yet.
  let wrote = false;
  const writeSummary = (step: string, system: string, messages: AiMessage[]) => {
    emit({ type: "progress", stage: "writing", message: "Writing your summary…" });
    return t(step, () =>
      streamJson(studySummarySchema, { ...common, tier: "quality", maxOutputTokens: settings.maxLongOutputTokens, system, messages }, (text) => {
        wrote = true;
        emit({ type: "text", text });
      }),
    );
  };

  let summary: StudySummary | undefined;

  // 1. Scanned PDFs (or every PDF, if configured): the file itself.
  if (pdf) {
    try {
      summary = await writeSummary("AI (quality, streamed): summary from PDF file", PROMPTS.studySummary("document", style), [
        { role: "user", content: `${header}\n\nThe document is attached as a PDF. Summarise all of it.`, files: [pdf] },
      ]);
    } catch (err) {
      // A PDF the provider can't open still has its extracted text to fall back on. Not once part of
      // the summary is on the page: then it stops there (the page keeps what it has and says it was
      // interrupted) instead of starting over.
      if (wrote || !(err instanceof AiError) || err.code === "busy" || err.code === "not_configured" || !hasRealText) throw err;
      console.warn(`[ai] PDF input failed (${err.code}); summarising the extracted text instead.`);
    }
  }

  // 2. Fits comfortably in one request: no sections.
  const singleCallLimit = Math.min(SUMMARY_SETTINGS.singleCallChars, settings.maxInputChars);
  if (!summary && text.length <= singleCallLimit) {
    summary = await writeSummary("AI (quality, streamed): summary from text", PROMPTS.studySummary("document", style), [
      { role: "user", content: `${header}\n\n<document>\n${text}\n</document>` },
    ]);
  }

  // 3. Long: notes on each section (fast model, in parallel), then one combined summary.
  if (!summary) {
    const sectionChars = Math.min(SUMMARY_SETTINGS.sectionChars, settings.maxInputChars);
    const parts = await t("split into sections", () => chunkForMap(text, sectionChars, SUMMARY_SETTINGS.maxSections));
    let done = 0;
    const sectionProgress = () =>
      emit({
        type: "progress",
        stage: "sections",
        message: `Reading section ${Math.min(done + 1, parts.length)} of ${parts.length}…`,
        done,
        total: parts.length,
      });
    sectionProgress();
    let busyFailures = 0;
    const readSection = (part: string, i: number, attempt: number) =>
      t(`AI (fast): notes on section ${i + 1}/${parts.length}${attempt > 1 ? " (retry)" : ""}`, () =>
        generateJson(studyNotesSchema, {
          ...common,
          tier: "fast",
          maxOutputTokens: 12_288,
          system: PROMPTS.studyNotes,
          messages: [{ role: "user", content: `${header}\nPart ${i + 1} of ${parts.length}:\n\n<part>\n${part}\n</part>` }],
        }),
      );
    const notes = await mapLimit(parts, settings.parallelRequests, async (part, i) => {
      try {
        try {
          return await readSection(part, i, 1);
        } catch (err) {
          // Every model busy right now: give it a few seconds and try this section once more.
          if (!(err instanceof AiError) || err.code !== "busy") throw err;
          emit({ type: "progress", stage: "waiting", message: "The AI is busy right now, trying again in 5 s…" });
          await new Promise((r) => setTimeout(r, 5_000));
          return await readSection(part, i, 2);
        }
      } catch (err) {
        // One unreadable section shouldn't sink the whole summary; it is listed as a gap instead.
        if (err instanceof AiError && err.code === "not_configured") throw err;
        if (err instanceof AiError && err.code === "busy") busyFailures++;
        console.warn(`[ai] notes on section ${i + 1} failed`, err instanceof Error ? err.message : err);
        return null;
      } finally {
        done++;
        sectionProgress();
      }
    });
    const usable = notes.filter((n) => n !== null).length;
    if (usable < Math.ceil(parts.length / 2)) throw new AiError(busyFailures ? "busy" : "bad_output");
    const notesMessage: AiMessage = {
      role: "user",
      content: `${header}\n\nNotes on each part of the document, in order:\n${notes
        .map((n, i) => `\n### Part ${i + 1}\n${n ? JSON.stringify(n) : "(This part could not be read. Mention it in \"gaps\".)"}`)
        .join("\n")}`,
    };
    summary = await writeSummary("AI (quality, streamed): combine section notes", PROMPTS.studySummary("notes", style), [notesMessage]);
  }

  const final = summary;
  return t("check numbers and keywords", () => (hasRealText ? groundNumbers(final, extractedText) : tidyKeywords(final)));
}

/**
 * Last trim before sending: page markers ("Page 3 of 10", "- 3 -") and runs of
 * spaces and blank lines cost tokens and time without adding meaning. Repeated
 * headers and footers are already removed by cleanExtractedText.
 */
export function compactForAi(text: string): string {
  return text
    .split("\n")
    .filter((line) => !/^\s*(?:page\s*\d+(?:\s*(?:of|\/)\s*\d+)?|-\s*\d+\s*-|\d+\s*\/\s*\d+)\s*$/i.test(line))
    .map((line) => line.replace(/[ \t ]{2,}/g, (m) => (m.includes("\t") ? "\t" : " ")).trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Drop numerical results whose digits don't appear anywhere in the document's
 * text: the model must not invent or compute values the document doesn't give.
 */
export function groundNumbers(summary: StudySummary, sourceText: string): StudySummary {
  const source = digitsKey(sourceText);
  const grounded = (value: string) => (value.match(/\d+(?:[.,]\d+)*/g) ?? []).every((run) => source.includes(digitsKey(run)));
  const numbers = summary.keyInformation.numbers.filter((n) => grounded(n.value));
  if (numbers.length < summary.keyInformation.numbers.length) {
    console.warn(`[ai] dropped ${summary.keyInformation.numbers.length - numbers.length} number(s) not found in the document`);
  }
  return tidyKeywords({ ...summary, keyInformation: { ...summary.keyInformation, numbers } });
}

/** "1,000.5" and "1 000.5" both become "1000.5", so formatting differences don't count as invented. */
function digitsKey(text: string) {
  return text.replace(/(\d)[,   ](?=\d{3}\b)/g, "$1");
}

/** Keep each keyword once, and only if it appears somewhere in the summary (so it can be highlighted). */
function tidyKeywords(summary: StudySummary): StudySummary {
  const body = JSON.stringify({ ...summary, keywords: [] }).toLowerCase();
  const seen = new Set<string>();
  const keywords = summary.keywords.filter((k) => {
    const key = k.toLowerCase();
    if (k.length < 2 || seen.has(key) || !body.includes(key)) return false;
    seen.add(key);
    return true;
  });
  return { ...summary, keywords };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i], i);
      }
    }),
  );
  return results;
}
