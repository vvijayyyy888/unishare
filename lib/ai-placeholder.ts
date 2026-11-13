// Placeholder "AI": builds study aids and tutor replies from the document's own
// structure (headings, sentences and "**Term** — definition" lines), so the UI
// can be built and tested before a real model is connected. Delete this file
// once lib/ai.ts calls a real model.

import { cleanExtractedText } from "./clean-text";
import type {
  ChatMessage,
  Concept,
  MindMapNode,
  QuizQuestion,
  StudySummary,
  TutorMeta,
} from "./types";

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

interface ParsedSection {
  heading: string;
  sentences: string[];
  concepts: Concept[];
}

export interface Parsed {
  title: string;
  sections: ParsedSection[];
  concepts: Concept[];
  sentences: string[];
  seed: number;
}

const CONCEPT_LINE = /^[-*]\s+\*\*(.+?)\*\*\s*[—–:-]\s*(.+)$/;

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function parse(text: string): Parsed {
  const lines = cleanExtractedText(text).split("\n");
  let title = "";
  const sections: ParsedSection[] = [];
  let current: ParsedSection | null = null;

  const ensureSection = () => {
    if (!current) {
      current = { heading: "Key points", sentences: [], concepts: [] };
      sections.push(current);
    }
    return current;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("# ")) {
      title ||= line.slice(2).trim();
    } else if (line.startsWith("## ")) {
      current = { heading: line.slice(3).trim(), sentences: [], concepts: [] };
      sections.push(current);
    } else {
      const section = ensureSection();
      const match = line.match(CONCEPT_LINE);
      if (match) {
        const [first, ...rest] = splitSentences(match[2]);
        section.concepts.push({
          term: match[1].trim(),
          definition: first ?? match[2],
          whyItMatters: rest.join(" ") || `It is one of the core ideas in ${section.heading.toLowerCase()}.`,
        });
      } else {
        section.sentences.push(...splitSentences(line.replace(/^[-*•▪◦·]\s*/, "")));
      }
    }
  }

  const sentences = sections.flatMap((s) => s.sentences);
  let concepts = sections.flatMap((s) => s.concepts);
  if (concepts.length < 4) concepts = [...concepts, ...keywordConcepts(sentences, concepts)];

  return {
    title: title || "this material",
    sections: sections.filter((s) => s.sentences.length || s.concepts.length),
    concepts,
    sentences,
    seed: hash(text),
  };
}

const STOPWORDS = new Set(
  "about above after again against because before being below between could during every further their there these those through under until where which while would should other another always often never something someone".split(
    " ",
  ),
);

/** Fallback for unstructured text: treat frequent long words as concepts. */
function keywordConcepts(sentences: string[], existing: Concept[]): Concept[] {
  const counts = new Map<string, number>();
  for (const s of sentences) {
    for (const w of s.toLowerCase().match(/[a-z][a-z-]{5,}/g) ?? []) {
      if (!STOPWORDS.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
    }
  }
  const taken = new Set(existing.map((c) => c.term.toLowerCase()));
  return [...counts.entries()]
    .filter(([w]) => !taken.has(w))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6 - existing.length)
    .map(([word, n]) => ({
      term: word[0].toUpperCase() + word.slice(1),
      definition: sentences.find((s) => s.toLowerCase().includes(word)) ?? `A key term in the material.`,
      whyItMatters: `It appears ${n} time${n === 1 ? "" : "s"} in the material, so it is central to the topic.`,
    }));
}

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

const plain = (s: string) => s.replace(/\*\*(.+?)\*\*/g, "$1").replace(/`/g, "").trim();
const withPeriod = (s: string) => (/[.!?]["”’)]?$/.test(s) ? s : `${s}.`);
const noPeriod = (s: string) => s.replace(/[.!?]+$/, "");
/** Lower-case the first letter unless it starts an acronym ("DNA", "UTC"). */
/** Lower-case the first letter, unless the first word has other capitals ("DNA", "Big-O", "iPhone"). */
const lowerFirst = (s: string) => {
  const firstWord = s.split(/\s/)[0];
  return s.length > 1 && !/[A-Z]/.test(firstWord.slice(1)) ? s[0].toLowerCase() + s.slice(1) : s;
};
const words = (s: string) => (s.toLowerCase().match(/[a-z][a-z-]{3,}/g) ?? []).filter((w) => !STOPWORDS.has(w));

// ---------------------------------------------------------------------------
// Summary: notes per section (map), then one plain-language summary (reduce)
// ---------------------------------------------------------------------------

/** What one section of the document contributes to the summary. */
export interface SectionNotes {
  heading: string;
  /** Whether the heading came from the document (not a default). */
  hasHeading: boolean;
  /** 0 = first section, 1 = last. */
  position: number;
  /** Short plain sentences from the section's text. */
  facts: string[];
  /** A term explained in a few words, optionally followed by why it matters (kept together). */
  terms: { term: string; sentences: string[] }[];
  /** A "Takeaways"/"Conclusion" section, used for the final line. */
  isConclusion: boolean;
  /** Nothing usable (e.g. only the document title). */
  empty: boolean;
}

const MAX_SENTENCE_WORDS = 20;
const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;
const genericWhy = (w: string) => /^It is one of the core ideas|^It appears \d+ time/.test(w);
const dropAsides = (s: string) => s.replace(/\s\([^)]*\)/g, "").replace(/\s{2,}/g, " ").trim();

/**
 * Make a sentence short and plain: drop asides in brackets, and if it is still
 * long, keep only its first clause. Returns null when no clean short version exists.
 */
function simplify(sentence: string, maxWords = MAX_SENTENCE_WORDS): string | null {
  // Keep formula-like brackets such as O(1) or f(n): only drop asides that contain a space.
  let s = plain(sentence)
    .replace(/^[•▪◦·]\s*/, "")
    .replace(/^\d+(\.\d+)+\s+/, "") // section numbers like "10.3.4"
    .replace(/\s\([^)]*\s[^)]*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  // A lower-case start means the sentence began somewhere we don't have; no end
  // punctuation means it was cut off (e.g. at a page break).
  if (!s || /^[a-z]/.test(s) || !/[.!?]["”’)]?$/.test(s) || !isReadableSentence(s)) return null;
  if (wordCount(s) > maxWords) {
    const clause = s.split(/;|:\s|\s[—–]\s|,\s(?=(?:and|but|so|which|because|while|since|meaning|as|although)\b)/)[0].trim();
    if (wordCount(clause) < 6 || wordCount(clause) > maxWords || !isReadableSentence(clause)) return null;
    s = clause;
  }
  // Sentences that are mostly a list of items are hard to read.
  if ((s.match(/,/g) ?? []).length >= 3) return null;
  if (wordCount(s) < 5) return null;
  return withPeriod(s[0].toUpperCase() + s.slice(1));
}

const EXERCISE_START =
  /^(differentiate|explain|describe|discuss|write|list|name|define|compare|state|give|draw|identify|what|why|how|which|who|when|where|help|suppose|consider|find|calculate|fill|answer|match)\b/i;

/**
 * Skip things that aren't readable statements: list intros ("…includes:"),
 * questions and exercise prompts, figure/table captions, diagram labels
 * (mostly capitalised words), number-heavy lines, and fragments cut mid-phrase.
 */
function isReadableSentence(s: string): boolean {
  if (/:\s*$/.test(s) || /\?["”]?\s*$/.test(s)) return false;
  if (/["”]\s+[—–-]\s+[A-Z]/.test(s)) return false; // quotation with attribution ("…” — Name)
  if (EXERCISE_START.test(s)) return false;
  if (/\b(figure|fig\.|table)\s*\d/i.test(s)) return false;
  const ws = s.split(/\s+/);
  if (ws.length >= 5 && ws.filter((w) => /^[A-Z0-9]/.test(w)).length / ws.length > 0.5) return false;
  if ((s.match(/\d/g) ?? []).length > 8) return false;
  if (/\b(\w{3,})\s+\1\b/i.test(s)) return false; // "Modem Modem": diagram labels
  if ((s.match(/(^|\s)[a-eA-E]\)\s/g) ?? []).length >= 2) return false; // "a) Switch b) Router": exercise options
  if (/\b(is|are|was|that|the|of|and|to|a|an|with|for|in|on|by|or|which|as|from|into|its|their)\.$/i.test(s)) return false;
  return true;
}

/** A few-word explanation of a term, from the first clause of its definition. */
function gloss(definition: string): string | null {
  const first = noPeriod(plain(definition)).split(/:\s|;|,\s(?=(?:meaning|which|so|and)\b)/)[0].trim();
  return wordCount(first) >= 2 && wordCount(first) <= 14 ? lowerFirst(first) : null;
}

/** Map step: short notes for one section of the document. */
export function summariseSection(sectionText: string, index: number, total: number): SectionNotes {
  const p = parse(sectionText);
  const hasHeading = /^##\s/m.test(sectionText);
  const heading = hasHeading ? (p.sections[0]?.heading ?? "") : "";
  // Only terms the document defines ("**Term** — definition"), not guessed keywords.
  const defined = new Set(
    sectionText
      .split(/\r?\n/)
      .map((l) => l.trim().match(CONCEPT_LINE)?.[1]?.trim())
      .filter(Boolean),
  );
  const terms = p.concepts
    .filter((c) => defined.has(c.term))
    .flatMap((c) => {
      const g = gloss(c.definition);
      if (!g) return [];
      const why = genericWhy(c.whyItMatters) ? null : simplify(c.whyItMatters);
      return [{ term: c.term, sentences: why ? [`${c.term} means ${noPeriod(g)}.`, why] : [`${c.term} means ${noPeriod(g)}.`] }];
    });
  const facts = p.sentences.map((s) => simplify(s)).filter((s): s is string => Boolean(s));
  return {
    heading,
    hasHeading,
    position: total > 1 ? index / (total - 1) : 0,
    facts,
    terms,
    isConclusion: hasHeading && /takeaway|conclusion|summary|key points|in short|final/i.test(heading),
    empty: !facts.length && !terms.length,
  };
}

export const SUMMARY_BUDGETS = {
  short: { words: 100, maxParagraphs: 3, maxSentences: 2, keyTerms: 3 },
  standard: { words: 250, maxParagraphs: 6, maxSentences: 4, keyTerms: 4 },
  detailed: { words: 500, maxParagraphs: 11, maxSentences: 4, keyTerms: 5 },
} as const;

/** Reduce step: combine section notes into one summary of the chosen length. */
export function combineSummary(
  allNotes: SectionNotes[],
  title: string,
  length: keyof typeof SUMMARY_BUDGETS,
  salt = 0,
): StudySummary {
  const budget = SUMMARY_BUDGETS[length];
  const rand = mulberry32(hash(title) ^ salt);
  const notes = allNotes.filter((n) => !n.empty);
  const content = notes.filter((n) => !n.isConclusion).length ? notes.filter((n) => !n.isConclusion) : notes;
  const cleanTitle = noPeriod(plain(title));
  const used = new Set<string>();
  const norm = (s: string) => s.toLowerCase().replace(/^(next|after that|then|later|finally|the document also explains that),?\s*/i, "").replace(/\W+/g, " ").trim();

  // One sentence on what the document is about.
  const headings = content.filter((n) => n.hasHeading).map((n) => lowerFirst(dropAsides(plain(n.heading))));
  const distinct = [...new Set(headings)];
  const oneSentence =
    distinct.length >= 2 && length !== "short"
      ? `“${cleanTitle}” explains ${distinct.length > 8 ? "many" : numberWord(distinct.length)} main ideas, starting with ${distinct[0]} and ending with ${distinct.at(-1)}.`
      : `This document is about ${cleanTitle}.`;

  // One-sentence takeaway: the conclusion if there is one, else why the main idea matters.
  const conclusion = notes.find((n) => n.isConclusion);
  const whyLine = content.flatMap((n) => n.terms).find((t) => t.sentences[1]);
  const takeaway =
    conclusion?.facts[0] ??
    (whyLine ? whyLine.sentences[1].replace(/^It\b/, whyLine.term) : null) ??
    mostRepresentative(content) ??
    `The main point is to understand how these ideas fit together.`;
  used.add(norm(takeaway));

  const target = budget.words - wordCount(oneSentence) - wordCount(takeaway);
  const connectors = ["Next, ", "After that, ", "Then, ", "The document also explains that ", "Later, "];
  const introduced = new Set<string>();
  let words = 0;

  // Build a paragraph (one main idea) from one section's notes.
  const paragraphFrom = (note: SectionNotes, index: number, isLast: boolean) => {
    const sentences: string[] = [];
    const fits = (n: number) => sentences.length + n <= budget.maxSentences;
    const push = (s: string) => {
      used.add(norm(s));
      sentences.push(s);
      words += wordCount(s);
    };
    // Candidate blocks: the section's main fact, new terms (with their "why"), other facts.
    // A short summary prefers the shortest sentences so it stays near its word budget.
    const brief = length === "short";
    const byLength = (a: string[], b: string[]) => wordCount(a.join(" ")) - wordCount(b.join(" "));
    const termBlocks = shuffle(note.terms.filter((t) => !introduced.has(t.term.toLowerCase())), rand).map((t) =>
      brief ? t.sentences.slice(0, 1) : t.sentences,
    );
    const otherFacts = shuffle(note.facts.slice(1), rand).map((f) => [f]);
    const blocks: string[][] = [
      ...note.facts.slice(0, 1).map((f) => [f]),
      ...(brief ? termBlocks.sort(byLength) : termBlocks),
      ...(brief ? otherFacts.sort(byLength) : otherFacts),
    ];
    for (const full of blocks) {
      // A term with its "why" is kept together; if the pair doesn't fit, use just the explanation.
      const block = fits(full.length) ? full : full.slice(0, 1);
      if (block.some((s) => used.has(norm(s))) || !fits(block.length)) continue;
      if (sentences.length >= 2 && words >= target) break;
      block.forEach(push);
      note.terms.forEach((t) => sentences.some((s) => s.startsWith(`${t.term} means`)) && introduced.add(t.term.toLowerCase()));
    }
    // One sentence is not a paragraph: let the caller try another section instead.
    if (sentences.length < 2) {
      sentences.forEach((s) => used.delete(norm(s)));
      words -= sentences.reduce((n, s) => n + wordCount(s), 0);
      return null;
    }
    if (index > 0) {
      const lead = isLast && index > 1 ? "Finally, " : connectors[(index - 1) % connectors.length];
      sentences[0] = `${lead}${lowerFirst(sentences[0])}`;
    }
    return sentences.join(" ");
  };

  // Start with paragraphs spread over the whole document, then add more while under the word budget.
  const perParagraph = budget.maxSentences * 12;
  const startCount = Math.min(content.length, budget.maxParagraphs, Math.max(2, Math.round(target / perParagraph)));
  const order = spreadOrder(content.length);
  const picked = new Set(order.slice(0, startCount));
  for (const i of order.slice(startCount)) {
    if (picked.size >= budget.maxParagraphs) break;
    if (words + perParagraph * picked.size >= target) break;
    picked.add(i);
  }
  // Make sure enough defined terms are covered to explain (and bold) 3–5 of them:
  // swap a middle pick for the unpicked section richest in terms. The first and
  // last sections stay so the summary still spans the whole document.
  // Terms a paragraph can actually explain: it opens with a fact when the section has one.
  const termsIn = (i: number) =>
    Math.min(content[i].terms.length, budget.maxSentences - (content[i].facts.length ? 1 : 0));
  const totalTerms = () => [...picked].reduce((n, i) => n + termsIn(i), 0);
  for (let guard = 0; totalTerms() < budget.keyTerms && guard < content.length; guard++) {
    const middle = [...picked].filter((i) => i !== 0 && i !== content.length - 1).sort((a, b) => termsIn(a) - termsIn(b))[0];
    const richest = order.filter((i) => !picked.has(i)).sort((a, b) => termsIn(b) - termsIn(a))[0];
    if (middle === undefined || richest === undefined || termsIn(richest) <= termsIn(middle)) break;
    picked.delete(middle);
    picked.add(richest);
  }
  const chosen = [...picked].sort((a, b) => a - b).map((i) => content[i]);

  const paragraphs: string[] = [];
  const spare = order.filter((i) => !picked.has(i)).map((i) => content[i]);
  chosen.forEach((note, i) => {
    let para = paragraphFrom(note, paragraphs.length, i === chosen.length - 1);
    // Section had nothing new (e.g. repeated content): use an unused section instead.
    while (!para && spare.length) para = paragraphFrom(spare.shift()!, paragraphs.length, i === chosen.length - 1);
    if (para) paragraphs.push(para);
  });

  // Bold 3–5 defined terms that appear where the summary explains things (not just the title line).
  const text = [...paragraphs, takeaway].join(" ").toLowerCase();
  const defined = [...new Set(notes.flatMap((n) => n.terms.map((t) => t.term)))].filter((t) => text.includes(t.toLowerCase()));
  // Documents without "**Term** — definition" lines (e.g. PDFs): fall back to
  // abbreviations the document uses often, like LAN or DNA.
  const keyTerms = (defined.length >= 3 ? defined : [...defined, ...frequentAbbreviations(notes, text)]).slice(0, budget.keyTerms);

  return { oneSentence, paragraphs, takeaway, keyTerms };
}

/** The sentence that shares the most vocabulary with the whole document: a sensible takeaway. */
function mostRepresentative(notes: SectionNotes[]): string | null {
  const facts = notes.flatMap((n) => n.facts);
  if (!facts.length) return null;
  const freq = new Map<string, number>();
  facts.forEach((f) => new Set(words(f)).forEach((w) => freq.set(w, (freq.get(w) ?? 0) + 1)));
  const score = (f: string) => {
    const ws = [...new Set(words(f))];
    return ws.reduce((n, w) => n + (freq.get(w) ?? 0), 0) / Math.max(ws.length, 4);
  };
  return [...facts].sort((a, b) => score(b) - score(a))[0];
}

/** Abbreviations (LAN, DNA…) used at least 3 times in the notes and present in the (lower-cased) summary text. */
function frequentAbbreviations(notes: SectionNotes[], summaryText: string): string[] {
  const counts = new Map<string, number>();
  for (const fact of notes.flatMap((n) => n.facts)) {
    for (const abbr of fact.match(/\b[A-Z][A-Z0-9]{1,5}\b/g) ?? []) counts.set(abbr, (counts.get(abbr) ?? 0) + 1);
  }
  return [...counts]
    .filter(([abbr, n]) => n >= 3 && new RegExp(`\\b${escapeRegex(abbr.toLowerCase())}\\b`).test(summaryText))
    .sort((a, b) => b[1] - a[1])
    .map(([abbr]) => abbr);
}

/** Indices 0..n-1 ordered so that any prefix is spread evenly across the range (ends first, then middles). */
function spreadOrder(n: number): number[] {
  if (n <= 2) return Array.from({ length: n }, (_, i) => i);
  const order = [0, n - 1];
  const seen = new Set(order);
  for (let parts = 2; order.length < n; parts *= 2) {
    for (let k = 1; k < parts; k += 2) {
      const i = Math.round((k * (n - 1)) / parts);
      if (!seen.has(i)) {
        seen.add(i);
        order.push(i);
      }
    }
    if (parts > n * 2) {
      for (let i = 0; i < n; i++) if (!seen.has(i)) order.push(i);
      break;
    }
  }
  return order;
}

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight"];
const numberWord = (n: number) => NUMBER_WORDS[n] ?? String(n);

// ---------------------------------------------------------------------------
// Quiz: varied difficulty, topics tracked so new quizzes cover new ground
// ---------------------------------------------------------------------------

const FILLER_OPTIONS = ["None of these", "All of these", "It is not covered"];

export interface QuizBuildRequest {
  count: number;
  /** Topics already tested in this session: avoid them while new ones remain. */
  excludeTopics?: string[];
  /** Earlier question texts: never repeat these. */
  previousQuestions?: string[];
  /** Varies the selection between calls. */
  salt?: number;
}

export interface QuizBuildResult {
  questions: QuizQuestion[];
  /** How many distinct testable topics the material has (approximately). */
  estimatedTopics: number;
}

interface Candidate {
  q: QuizQuestion;
  /** Where in the document the question comes from, 0 (start) to 1 (end). */
  pos: number;
  /** "Deeper" styles are used once the basic questions on a topic are spent. */
  deeper: boolean;
}

/** Normalise question text so copies with different punctuation or case still match. */
export function normaliseQuestion(text: string): string {
  return text
    .toLowerCase()
    .replace(/[“”"‘’'`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function buildQuiz(p: Parsed, req: QuizBuildRequest): QuizBuildResult {
  const rand = mulberry32((p.seed ^ (req.salt ?? 0)) >>> 0);
  const pool = p.concepts;
  const genericWhy = (w: string) => /^It is one of the core ideas|^It appears \d+ time/.test(w);

  const optionsFor = (correct: string, others: string[]) => {
    const distractors = shuffle(
      [...new Set(others.filter((o) => o.toLowerCase() !== correct.toLowerCase()))],
      rand,
    ).slice(0, 3);
    while (distractors.length < 3) distractors.push(FILLER_OPTIONS[distractors.length]);
    const options = shuffle([correct, ...distractors], rand);
    return { options, answerIndex: options.indexOf(correct) };
  };

  // Position of each question in the document, so selections can be spread out.
  const sectionCount = Math.max(p.sections.length, 1);
  const conceptPos = (c: Concept) => {
    const i = p.sections.findIndex((s) => s.concepts.includes(c));
    return i < 0 ? 0.5 : (i + 0.5) / sectionCount;
  };
  const sentencePos = (i: number) => (i + 0.5) / Math.max(p.sentences.length, 1);

  const candidates: Candidate[] = [];
  const add = (
    q: Omit<QuizQuestion, "options" | "answerIndex"> & { correct: string; others: string[] },
    pos: number,
    deeper = false,
  ) => {
    const { correct, others, ...rest } = q;
    candidates.push({ q: { ...rest, ...optionsFor(correct, others) }, pos, deeper });
  };

  const terms = pool.map((c) => c.term);
  const defs = pool.map((c) => plain(c.definition));
  const whys = pool.map((c) => plain(c.whyItMatters)).filter((w) => !genericWhy(w));

  for (const c of pool) {
    const pos = conceptPos(c);
    const def = plain(c.definition);
    const why = plain(c.whyItMatters);
    const explanation = `${c.term}: ${def} ${why}`;
    // Easy: recognise the term from its definition.
    add({ question: `Which term matches this description? “${noPeriod(def)}”`, correct: c.term, others: terms, explanation, difficulty: "easy", topic: c.term }, pos);
    // Medium: pick the right definition.
    add({ question: `Which statement best describes “${c.term}”?`, correct: def, others: defs, explanation, difficulty: "medium", topic: c.term }, pos);
    if (!genericWhy(why) && whys.length >= 4) {
      // Deeper (medium): why it matters.
      add({ question: `According to the material, why does “${c.term}” matter?`, correct: why, others: whys, explanation: `${c.term} matters because: ${why}`, difficulty: "medium", topic: c.term }, pos, true);
      // Deeper (easy): recognise the concept from its importance.
      add({ question: `Which concept is this about? “${noPeriod(why)}”`, correct: c.term, others: terms, explanation, difficulty: "easy", topic: c.term }, pos, true);
    }
    // Deeper (hard): apply the concept to an example from the text.
    const exampleIdx = p.sentences.findIndex(
      (s) =>
        plain(s) !== def &&
        new RegExp(`\\b${escapeRegex(c.term)}\\b`, "i").test(s) &&
        /for example|such as|e\.g\.|for instance|\d|because|so /i.test(s),
    );
    if (exampleIdx >= 0) {
      const original = plain(p.sentences[exampleIdx]);
      const masked = original.replace(new RegExp(`\\b${escapeRegex(c.term)}\\b`, "gi"), "[this idea]");
      add({ question: `Which concept is at work in this example? “${masked}”`, correct: c.term, others: terms, explanation: `The material says: “${original}”`, difficulty: "hard", topic: c.term }, sentencePos(exampleIdx), true);
    }
  }

  // Hard: fill in a key word, from every usable sentence across the whole document.
  const keywordPool = [
    ...new Set(
      p.sentences.flatMap((s) => s.match(/\b[A-Za-z][a-z-]{6,}\b/g) ?? []).filter((w) => !STOPWORDS.has(w.toLowerCase())),
    ),
  ];
  p.sentences.forEach((sentence, i) => {
    const s = plain(sentence);
    if (s.length < 50 || s.length > 260) return;
    const inSentence = terms.filter((t) => new RegExp(`\\b${escapeRegex(t)}\\b`, "i").test(s));
    const longWords = [...new Set((s.match(/\b[A-Za-z][a-z-]{6,}\b/g) ?? []).filter((w) => !STOPWORDS.has(w.toLowerCase())))].sort(
      (a, b) => b.length - a.length,
    );
    // Each sentence is one fact with a stable topic (its key term, or its most
    // distinctive word). Up to three different blanks give later quizzes new
    // questions on the same fact ("go deeper on details").
    const choices = (inSentence.length ? inSentence : longWords).slice(0, 3);
    if (!choices.length) return;
    const factTopic = inSentence.length ? null : longWords[0][0].toUpperCase() + longWords[0].slice(1).toLowerCase();
    choices.forEach((blank, variant) => {
      const others = (inSentence.length ? terms : keywordPool).filter((w) => !new RegExp(`\\b${escapeRegex(w)}\\b`, "i").test(s));
      if (others.length < 3) return;
      const gapped = s.replace(new RegExp(`\\b${escapeRegex(blank)}\\b`, "gi"), "_____");
      add(
        { question: `Fill in the blank: “${gapped}”`, correct: blank, others, explanation: `The material says: “${s}”`, difficulty: "hard", topic: factTopic ?? blank },
        sentencePos(i),
        variant > 0,
      );
    });
  });

  const allTopics = new Set(candidates.map((c) => c.q.topic.toLowerCase()));

  // Never repeat an earlier question, and drop identical texts within this pool.
  const previous = new Set((req.previousQuestions ?? []).map(normaliseQuestion));
  const seen = new Set<string>();
  const usable = candidates.filter((c) => {
    const key = normaliseQuestion(c.q.question);
    if (previous.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const excluded = new Set((req.excludeTopics ?? []).map((t) => t.toLowerCase()));
  const isNewTopic = (c: Candidate) => !excluded.has(c.q.topic.toLowerCase());

  const out: QuizQuestion[] = [];
  const topicsInQuiz = new Set<string>();
  const take = (list: Candidate[], uniqueTopics: boolean) => {
    // Interleave difficulties; within each, spread picks across the document.
    const byDifficulty = (["easy", "medium", "hard"] as const).map((d) =>
      spreadOut(
        shuffle(list.filter((c) => c.q.difficulty === d), rand).sort((a, b) => a.pos - b.pos),
        rand,
      ),
    );
    for (let round = 0; out.length < req.count && byDifficulty.some((l) => l.length); round++) {
      const next = byDifficulty[round % 3].shift();
      if (!next) continue;
      const topic = next.q.topic.toLowerCase();
      if (out.includes(next.q) || (uniqueTopics && topicsInQuiz.has(topic))) continue;
      topicsInQuiz.add(topic);
      out.push(next.q);
    }
  };

  // 1. New topics: basic styles first, one question per topic.
  take(usable.filter((c) => isNewTopic(c) && !c.deeper), true);
  take(usable.filter(isNewTopic), true);
  // 2. Material mostly covered: go deeper on covered topics with new question styles.
  take(usable.filter((c) => !isNewTopic(c) && c.deeper), true);
  take(usable.filter((c) => !isNewTopic(c)), true);
  // 3. Still short: allow a second question on the same topic.
  take(usable, false);

  return { questions: out, estimatedTopics: allTopics.size };
}

/** Reorder a position-sorted list so picks alternate across the document instead of running from the start. */
function spreadOut<T>(sorted: T[], rand: () => number): T[] {
  if (sorted.length < 3) return sorted;
  const stride = Math.max(2, Math.round(Math.sqrt(sorted.length)));
  const offset = Math.floor(rand() * stride);
  const order: T[] = [];
  for (let k = 0; k < stride; k++) {
    for (let i = (k + offset) % stride; i < sorted.length; i += stride) order.push(sorted[i]);
  }
  return [...new Set(order)];
}


// ---------------------------------------------------------------------------
// Mind map
// ---------------------------------------------------------------------------

const shorten = (sentence: string, n = 7) => {
  const parts = noPeriod(plain(sentence)).split(/\s+/);
  return parts.length > n ? `${parts.slice(0, n).join(" ")}…` : parts.join(" ");
};

export function buildMindMap(p: Parsed, title: string): MindMapNode {
  return {
    label: plain(title),
    children: p.sections.map((s) => ({
      label: s.heading,
      children: s.concepts.length
        ? s.concepts.slice(0, 4).map((c, i) => ({ label: c.term, note: shorten(c.definition, 14), ...(i === 0 ? { marker: "important" as const } : {}) }))
        : s.sentences.slice(0, 4).map((sent) => ({ label: shorten(sent, 6) })),
    })),
  };
}

// ---------------------------------------------------------------------------
// Tutor: a small rule-based conversation that keeps context
// ---------------------------------------------------------------------------

export interface TutorTurn {
  text: string;
  suggestions: string[];
  meta?: TutorMeta;
}

const QUIZ_LENGTH = 5;
const LETTERS = ["A", "B", "C", "D"];

export function tutorOpeningTurn(p: Parsed, title: string): TutorTurn {
  const c = p.concepts;
  const suggestions =
    c.length >= 4
      ? [`What is ${c[0].term}?`, `Why does ${c[1].term} matter?`, `How are ${c[2].term} and ${c[3].term} different?`]
      : [`What is the main idea?`, `Explain ${c[0]?.term ?? "the key terms"}`, "Quiz me"];
  return {
    text:
      `Hi! I'm your study tutor for **${plain(title)}**. I've read through it, and I'm here to help you really understand it, not just memorise it.\n\n` +
      `Ask me anything about the material, or pick one of the questions below to get started.`,
    suggestions,
  };
}

/** Compose the next tutor turn from the whole conversation so far. */
export function tutorTurn(p: Parsed, title: string, history: ChatMessage[], userMessage: string): TutorTurn {
  const msg = userMessage.trim();
  const q = msg.toLowerCase();
  const lastTutor = [...history].reverse().find((m) => m.role === "assistant");
  const meta = lastTutor?.meta;
  const topicName = [...history].reverse().find((m) => m.meta?.topic)?.meta?.topic;
  const topic = p.concepts.find((c) => c.term === topicName);
  const pickSeed = hash(msg + history.length);

  // Quick actions
  if (/^stop( the)? quiz|^end( the)? quiz|^stop$/.test(q)) {
    return {
      text: meta?.quiz
        ? `No problem, we'll stop here. You got **${meta.quiz.correct} of ${meta.quiz.total}** right. ${encouragement(meta.quiz.correct, meta.quiz.total)}`
        : "We're not in a quiz right now, but I'm happy to start one!",
      suggestions: ["Quiz me", "Summarise this chat"],
      meta: meta?.quiz ? { quizResult: { correct: meta.quiz.correct, total: meta.quiz.total } } : undefined,
    };
  }
  if (/^quiz me( again)?\b/.test(q)) return quizQuestion(p, [], 0, 0, "Let's do it! I'll ask one question at a time.");
  if (/^summari[sz]e (this|the) chat/.test(q)) return summariseChat(history);
  if (/^explain (it )?simpler|^simpler|^explain like/.test(q)) return topic ? simpler(topic) : askWhichTopic(p, "simplify");
  if (/^give (me )?an example|^example/.test(q)) return topic ? example(p, topic) : askWhichTopic(p, "give an example of");

  // A pending "Quiz me" question: this message is the answer.
  if (meta?.quiz) return gradeQuiz(p, meta.quiz, msg);

  // A pending check-your-understanding question.
  if (meta?.awaitingCheck && topic && !/\?\s*$/.test(msg) && !mentionedConcepts(p, q).length) return checkUnderstanding(topic, msg);

  if (/^(hi|hello|hey|hiya|good (morning|afternoon|evening))\b/.test(q)) {
    return { text: `Hello! What would you like to work on in **${plain(title)}**?`, suggestions: tutorOpeningTurn(p, title).suggestions };
  }
  if (/^(thanks|thank you|thx|cheers)\b/.test(q)) {
    return { text: "You're welcome! You're making good progress. Want to test yourself to lock it in?", suggestions: ["Quiz me", "Summarise this chat"] };
  }

  const mentioned = mentionedConcepts(p, q);
  if (mentioned.length >= 2) return compare(mentioned[0], mentioned[1]);
  if (mentioned.length === 1) return explain(p, mentioned[0], pickSeed);

  // Follow-ups like "why?", "tell me more", "how does it work?" refer to the current topic.
  if (topic && /^(why|how|what about|tell me more|more|and|so|it|that|this|can you)\b|\b(it|that|this)\b/.test(q)) {
    if (/^why\b/.test(q)) {
      return { text: `Here's why **${topic.term}** matters: ${plain(topic.whyItMatters)}\n\nDoes that connect with what you already know? **What do you think would go wrong without it?**`, suggestions: ["Give an example", "Explain simpler", "Quiz me"], meta: { topic: topic.term, awaitingCheck: true } };
    }
    return moreAbout(p, topic);
  }

  return fromDocument(p, title, msg);
}

function mentionedConcepts(p: Parsed, q: string): Concept[] {
  return p.concepts.filter((c) => {
    const t = c.term.toLowerCase();
    return q.includes(t) || (t.split(/\s+/).length > 1 && t.split(/\s+/).every((w) => q.includes(w)));
  });
}

function nextConcept(p: Parsed, current: Concept) {
  const i = p.concepts.indexOf(current);
  return p.concepts[(i + 1) % p.concepts.length];
}

function explain(p: Parsed, c: Concept, seed: number): TutorTurn {
  const openers = ["Good question!", "Sure, let's look at that.", "Happy to explain.", "Great one to ask about."];
  const checks = [
    `In your own words, how would you explain **${c.term}** to a classmate?`,
    `Why do you think **${c.term}** is important here?`,
    `Can you think of a situation where **${c.term}** would come up?`,
  ];
  const next = nextConcept(p, c);
  return {
    text: `${openers[seed % openers.length]} **${c.term}** means ${lowerFirst(withPeriod(plain(c.definition)))}\n\n${plain(c.whyItMatters)}\n\nTo check it's clicked: ${checks[seed % checks.length]}`,
    suggestions: ["Give an example", "Explain simpler", ...(next && next !== c ? [`What is ${next.term}?`] : [])],
    meta: { topic: c.term, awaitingCheck: true },
  };
}

function simpler(c: Concept): TutorTurn {
  const core = noPeriod(plain(c.definition)).split(/[,;:(]| which | that /)[0];
  return {
    text: `Let's make it simpler. **${c.term}** is basically ${lowerFirst(core)}.\n\nThe one thing to remember: ${lowerFirst(withPeriod(plain(c.whyItMatters).split(/(?<=\.)\s/)[0]))}\n\nDoes this version make more sense? Try saying it back to me in one sentence.`,
    suggestions: ["Give an example", "Quiz me"],
    meta: { topic: c.term, awaitingCheck: true },
  };
}

function example(p: Parsed, c: Concept): TutorTurn {
  const term = c.term.toLowerCase();
  const candidates = p.sentences.map(plain).filter((s) => s !== plain(c.definition));
  const found =
    candidates.find((s) => s.toLowerCase().includes(term) && /for example|such as|e\.g\.|for instance|\d/.test(s.toLowerCase())) ??
    candidates.find((s) => s.toLowerCase().includes(term));
  if (!found) {
    return {
      text: `The document doesn't give a concrete example of **${c.term}**, so I won't make one up. What it does say is that ${lowerFirst(withPeriod(plain(c.definition)))}\n\nCan you think of an example yourself? Tell me and I'll help you check it.`,
      suggestions: ["Explain simpler", "Quiz me"],
      meta: { topic: c.term, awaitingCheck: true },
    };
  }
  return {
    text: `Here's an example from the material:\n\n> ${found}\n\nCan you see how that connects to **${c.term}**? What part of the example shows it?`,
    suggestions: ["Explain simpler", "Quiz me"],
    meta: { topic: c.term, awaitingCheck: true },
  };
}

function compare(a: Concept, b: Concept): TutorTurn {
  return {
    text: `Nice, comparing ideas is a great way to learn them.\n\n- **${a.term}**: ${plain(a.definition)}\n- **${b.term}**: ${plain(b.definition)}\n\nLooking at those two, **what would you say is the key difference?**`,
    suggestions: [`Why does ${a.term} matter?`, `Why does ${b.term} matter?`, "Quiz me"],
    meta: { topic: a.term, awaitingCheck: true },
  };
}

function moreAbout(p: Parsed, c: Concept): TutorTurn {
  const section = p.sections.find((s) => s.concepts.includes(c));
  const extra = (section?.sentences ?? []).slice(0, 2).map(plain).join(" ");
  return {
    text: `Building on **${c.term}**: ${plain(c.whyItMatters)}${extra ? `\n\nThe material also says: ${extra}` : ""}\n\nWhat part would you like to dig into next?`,
    suggestions: ["Give an example", "Explain simpler", "Quiz me"],
    meta: { topic: c.term },
  };
}

function checkUnderstanding(c: Concept, answer: string): TutorTurn {
  if (/^(i (don'?t|do not) know|not sure|no idea|idk|pass)\b/i.test(answer.trim())) {
    const hint = noPeriod(plain(c.definition)).split(/\s+/).slice(0, 6).join(" ");
    return {
      text: `That's completely fine, that's what I'm here for. Here's a hint: it starts with "*${hint}…*". Want to have another go, or shall I explain it differently?`,
      suggestions: ["Explain simpler", "Give an example"],
      meta: { topic: c.term, awaitingCheck: true },
    };
  }
  const key = new Set([...words(c.definition), ...words(c.whyItMatters)]);
  const hits = [...new Set(words(answer))].filter((w) => key.has(w) || [...key].some((k) => k.startsWith(w.slice(0, 5)) && w.length >= 5));
  if (hits.length >= 3 || (key.size && hits.length / key.size >= 0.3)) {
    return {
      text: `Yes, that's it! You've got the key idea of **${c.term}**. ${encouragementLine()}\n\nWant to test yourself on the rest of the material?`,
      suggestions: ["Quiz me", "Give an example"],
      meta: { topic: c.term },
    };
  }
  if (hits.length) {
    return {
      text: `You're on the right track: mentioning *${hits.slice(0, 2).join("* and *")}* is spot on. The part to add is that ${lowerFirst(withPeriod(plain(c.definition)))}\n\nCan you put the whole idea together in one sentence?`,
      suggestions: ["Explain simpler", "Give an example"],
      meta: { topic: c.term, awaitingCheck: true },
    };
  }
  return {
    text: `Not quite, but that's okay. The key point is that **${c.term}** means ${lowerFirst(withPeriod(plain(c.definition)))}\n\nWould a simpler explanation or an example help?`,
    suggestions: ["Explain simpler", "Give an example"],
    meta: { topic: c.term },
  };
}

function quizQuestion(p: Parsed, asked: string[], correct: number, total: number, intro: string): TutorTurn {
  const remaining = p.concepts.filter((c) => !asked.includes(c.term));
  if (!remaining.length || total >= QUIZ_LENGTH) {
    return {
      text: `${intro}${intro ? "\n\n" : ""}That's the end of the quiz: you got **${correct} of ${total}** right. ${encouragement(correct, total)}`,
      suggestions: ["Quiz me again", "Summarise this chat"],
      meta: { quizResult: { correct, total } },
    };
  }
  const c = remaining[hash(asked.join("|") + total) % remaining.length];
  const others = shuffle(p.concepts.filter((x) => x !== c).map((x) => plain(x.definition)), mulberry32(hash(c.term + total))).slice(0, 3);
  const options = shuffle([plain(c.definition), ...others], mulberry32(hash(c.term)));
  return {
    text: `${intro}${intro ? "\n\n" : ""}**Question ${total + 1}:** Which statement best describes **${c.term}**?\n\n${options.map((o, i) => `- **${LETTERS[i]}.** ${o}`).join("\n")}\n\nReply with ${LETTERS.slice(0, options.length).join(", ")}, or answer in your own words.`,
    suggestions: [...LETTERS.slice(0, options.length), "Stop the quiz"],
    meta: { topic: c.term, quiz: { term: c.term, options, answerIndex: options.indexOf(plain(c.definition)), asked: [...asked, c.term], correct, total } },
  };
}

function gradeQuiz(p: Parsed, quiz: NonNullable<TutorMeta["quiz"]>, answer: string): TutorTurn {
  const c = p.concepts.find((x) => x.term === quiz.term)!;
  const letter = answer.trim().match(/^(?:option\s+)?([a-d])(?:[.)]|\s|$)/i)?.[1]?.toUpperCase();
  let chosen = letter ? LETTERS.indexOf(letter) : -1;
  if (chosen < 0) {
    // Answered in words: choose the option sharing the most words.
    const a = new Set(words(answer));
    const scores = quiz.options.map((o) => words(o).filter((w) => a.has(w)).length);
    const best = Math.max(...scores);
    if (best >= 2) chosen = scores.indexOf(best);
  }
  if (chosen < 0 || chosen >= quiz.options.length) {
    return {
      text: `I didn't quite catch an answer there. Reply with ${LETTERS.slice(0, quiz.options.length).join(", ")}, or say "stop the quiz".`,
      suggestions: [...LETTERS.slice(0, quiz.options.length), "Stop the quiz"],
      meta: { topic: quiz.term, quiz },
    };
  }
  const right = chosen === quiz.answerIndex;
  const feedback = right
    ? `**Correct!** ${plain(c.whyItMatters)}`
    : `**Not quite.** The answer is **${LETTERS[quiz.answerIndex]}**: ${quiz.options[quiz.answerIndex]} ${plain(c.whyItMatters)}`;
  return quizQuestion(p, quiz.asked, quiz.correct + (right ? 1 : 0), quiz.total + 1, feedback);
}

function summariseChat(history: ChatMessage[]): TutorTurn {
  // Topics discussed outside the quiz; the quiz is reported separately.
  const topics = [
    ...new Set(history.filter((m) => !m.meta?.quiz).map((m) => m.meta?.topic).filter((t): t is string => Boolean(t))),
  ];
  const quizzed = new Set(history.map((m) => m.meta?.quiz?.term).filter(Boolean));
  const lastQuiz = [...history].reverse().find((m) => m.meta?.quizResult || m.meta?.quiz)?.meta;
  const score = lastQuiz?.quizResult ?? lastQuiz?.quiz;
  const questions = history.filter((m) => m.role === "user" && m.content.trim().endsWith("?")).map((m) => m.content.trim());
  if (!topics.length && !questions.length) {
    return { text: "We haven't covered anything yet! Ask me a question or try a quick quiz to get started.", suggestions: ["Quiz me"] };
  }
  const lines = [
    ...topics.map((t) => `- We worked on **${t}**.`),
    ...(questions.length ? [`- You asked ${questions.length} question${questions.length === 1 ? "" : "s"}, most recently: *${questions.at(-1)}*`] : []),
    ...(score && score.total
      ? [`- Quiz: you answered **${score.correct} of ${score.total}** correctly across ${quizzed.size} topic${quizzed.size === 1 ? "" : "s"}.`]
      : []),
  ];
  return { text: `Here's a quick recap of our chat:\n\n${lines.join("\n")}\n\nWhat would you like to do next?`, suggestions: ["Quiz me", "Explain simpler"] };
}

function askWhichTopic(p: Parsed, verb: string): TutorTurn {
  const options = p.concepts.slice(0, 3).map((c) => c.term);
  return {
    text: `Sure! Which idea should I ${verb}? For example: ${options.map((o) => `**${o}**`).join(", ")}.`,
    suggestions: options.map((o) => `What is ${o}?`),
  };
}

function fromDocument(p: Parsed, title: string, question: string): TutorTurn {
  const qWords = new Set(words(question));
  const scored = p.sentences
    .map((s) => ({ s: plain(s), score: words(s).filter((w) => qWords.has(w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);
  const nearby = p.concepts.slice(0, 3).map((c) => c.term);
  if (!scored.length) {
    return {
      text: `Hmm, I can't find that in **${plain(title)}**, so I don't want to guess. The document focuses on ${nearby.map((t) => `**${t}**`).join(", ")}. Would you like to explore one of those?`,
      suggestions: nearby.map((t) => `What is ${t}?`),
    };
  }
  return {
    text: `Here's what the document says about that:\n\n> ${scored.map((x) => x.s).join(" ")}\n\nDoes that answer your question? **What do you think is the most important part of it?**`,
    suggestions: ["Explain simpler", "Quiz me", ...(nearby[0] ? [`What is ${nearby[0]}?`] : [])],
  };
}

const encouragement = (correct: number, total: number) =>
  total === 0
    ? "Come back any time for another round."
    : correct === total
      ? "Perfect score, brilliant work!"
      : correct / total >= 0.6
        ? "Nicely done. A quick review of the ones you missed will lock it in."
        : "Good effort! Every question you miss shows you exactly what to review next.";

const encouragementLine = () => "That's exactly the kind of understanding that sticks.";

// ---- small deterministic helpers ----

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
