import { generate } from "./ai";
import type { MaterialType } from "./constants";

// The clickable questions on an empty Tutor chat. They are built here, with no AI call: from the kind of
// material and, when the material's Core concepts were already generated, from those concepts' names.

const MAX_STARTERS = 4;

/** One question that suits each kind of material. */
const BY_TYPE: Record<MaterialType, string> = {
  Lecture: "Summarize this lecture in five key points",
  Questions: "Give me a hint for the first question",
  Projects: "What are the main steps of this project?",
  Code: "Explain what this code does, step by step",
  Book: "What is the main argument of this chapter?",
  Other: "Give me an example from this material",
};

const GENERIC = ["Explain the main idea simply", "What should I remember for an exam?"];

/** A concept's name as it is shown inside a question: one short line. */
const shorten = (term: string) => {
  const t = term.replace(/\s+/g, " ").trim();
  return t.length > 60 ? `${t.slice(0, 57).trimEnd()}…` : t;
};

/**
 * Three or four starter questions. With Core concepts: two about their names, then the one for this kind of
 * material, then the exam question. Without: the generic ones and the one for this kind of material.
 */
export function starterQuestions(materialType: MaterialType, conceptTerms: string[] = []): string[] {
  const terms = [...new Set(conceptTerms.map(shorten).filter(Boolean))];
  const about: string[] = [];
  if (terms[0]) about.push(`Explain "${terms[0]}" in simple words`);
  if (terms[2]) about.push(`How are "${terms[1]}" and "${terms[2]}" related?`);
  else if (terms[1]) about.push(`Why does "${terms[1]}" matter?`);
  const questions = about.length ? [...about, BY_TYPE[materialType], GENERIC[1]] : [GENERIC[0], BY_TYPE[materialType], GENERIC[1], "Give me an example"];
  return [...new Set(questions)].slice(0, MAX_STARTERS);
}

const known = new Map<string, string[]>();
const looking = new Map<string, Promise<string[]>>();

/**
 * The names of the material's Core concepts, if they were already generated (a lookup: never an AI call, never
 * counted), else an empty list. Remembered once found; failures (signed out, offline) and "not generated yet" are no concepts.
 */
export function conceptTerms(materialId: string): Promise<string[]> {
  const have = known.get(materialId);
  if (have) return Promise.resolve(have);
  let pending = looking.get(materialId);
  if (!pending) {
    pending = generate("concepts", materialId, { action: "lookup" })
      .then(({ result }) => (result ?? []).map((c) => c.term))
      .catch(() => [] as string[])
      .then((terms) => {
        if (terms.length) known.set(materialId, terms);
        looking.delete(materialId);
        return terms;
      });
    looking.set(materialId, pending);
  }
  return pending;
}
