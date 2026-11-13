import { z } from "zod";

const text = z.string().trim().min(1);

/**
 * At most `max` items: extra ones are dropped instead of rejecting the whole
 * answer. Models asked for a detailed summary often write a few more items
 * than the limit, and one extra exam question shouldn't throw away the summary.
 */
const capped = <T extends z.ZodType>(item: T, max: number) => z.array(item).transform((items) => items.slice(0, max));

const list = (max: number) => capped(text, max).default([]);
const termList = (max: number) => capped(z.object({ term: text, definition: text }), max).default([]);

/** A table; rows are padded or cut to the number of columns so it always renders. */
const tableSchema = z
  .object({
    caption: z.string().default(""),
    columns: z.array(text).min(2).transform((c) => c.slice(0, 8)),
    rows: z.array(z.array(z.coerce.string())).min(1).transform((r) => r.slice(0, 30)),
  })
  .transform((t) => ({
    ...t,
    rows: t.rows.map((r) => Array.from({ length: t.columns.length }, (_, i) => (r[i] ?? "").trim())),
  }));

/** The structured study summary shown on a material page. */
export const studySummarySchema = z.object({
  title: text,
  overview: z.object({ topic: text, purpose: text }),
  sections: z
    .array(
      z.object({
        heading: text,
        explanation: text,
        keyPoints: list(8),
        definitions: termList(8),
      }),
    )
    .min(1)
    .transform((s) => s.slice(0, 15)),
  keyInformation: z
    .object({
      facts: list(15),
      terms: termList(20),
      formulas: capped(z.object({ name: text, expression: text, meaning: z.string().default("") }), 15).default([]),
      numbers: capped(z.object({ label: text, value: z.coerce.string().trim().min(1), context: z.string().default("") }), 20).default([]),
      tables: capped(tableSchema, 4).default([]),
    })
    .default({ facts: [], terms: [], formulas: [], numbers: [], tables: [] }),
  results: z
    .object({
      applicable: z.boolean().default(false),
      items: capped(z.object({ finding: text, meaning: z.string().default("") }), 12).default([]),
      comparisons: capped(tableSchema, 4).default([]),
      notes: z.string().default(""),
    })
    .default({ applicable: false, items: [], comparisons: [], notes: "" }),
  conclusion: z.object({ findings: z.array(text).min(1).transform((f) => f.slice(0, 8)), lesson: text }),
  remember: z.array(text).min(1).transform((r) => r.slice(0, 15)),
  professorQuestions: z
    .array(
      z.object({
        question: text,
        answer: text,
        kind: z.enum(["concept", "implementation", "calculation", "result", "conclusion"]).catch("concept"),
      }),
    )
    .min(1)
    .transform((q) => q.slice(0, 10)),
  quickRevision: z.array(text).min(1).transform((q) => q.slice(0, 12)),
  gaps: list(10),
  keywords: list(30),
});

export type StudySummary = z.output<typeof studySummarySchema>;

/** Notes on one part of a long document, combined later into the study summary. */
export const studyNotesSchema = z.object({
  sections: capped(z.object({ heading: text, points: list(10) }), 10).default([]),
  definitions: termList(15),
  formulas: capped(z.object({ name: text, expression: text, meaning: z.string().default("") }), 15).default([]),
  numbers: capped(z.object({ label: text, value: z.coerce.string().trim().min(1), context: z.string().default("") }), 25).default([]),
  results: list(12),
  examples: list(8),
  tables: capped(tableSchema, 4).default([]),
  unclear: list(6),
});

export const quizQuestionSchema = z.object({
  question: text,
  // 4 options for multiple choice, 2 ("True", "False") for true/false.
  options: z.array(text).min(2).max(4),
  answerIndex: z.number().int().min(0).max(3),
  explanation: text,
  difficulty: z.enum(["easy", "medium", "hard"]).catch("medium"),
  topic: text,
}).refine((q) => q.answerIndex < q.options.length, { message: "answerIndex is not one of the options" });

export const quizSchema = z.object({
  estimatedTopics: z.number().int().positive().nullish(),
  questions: z.array(quizQuestionSchema).min(1),
});

const leaf = z.object({
  label: text,
  note: z.string().trim().max(200).optional().catch(undefined),
  marker: z.enum(["important", "question", "idea", "example", "warning"]).optional().catch(undefined),
  summary: z.string().trim().max(80).optional().catch(undefined),
});
const level3 = leaf.extend({ children: z.array(leaf).max(8).optional() });
const level2 = leaf.extend({ children: z.array(level3).max(8).optional() });
export const mindMapSchema = leaf.extend({ children: z.array(level2).min(1).max(10) });

export const conceptsSchema = z.object({
  concepts: z
    .array(z.object({ term: text, definition: text, whyItMatters: text }))
    .min(1)
    .max(15),
});

export const tutorSuggestionsSchema = z.array(text).max(4);
