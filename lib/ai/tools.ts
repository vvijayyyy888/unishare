import "server-only";
import type { z } from "zod";
import { normaliseQuestion } from "../ai-placeholder";
import { cleanExtractedText } from "../clean-text";
import type { QuizType } from "../study-options";
import type { Concept, MindMapNode, QuizQuestion } from "../types";
import { PROVIDER_SETTINGS, type ProviderId } from "./config";
import { sampleAcross } from "./context";
import { generateJson } from "./json";
import { PROMPTS } from "./prompts";
import { conceptsSchema, mindMapSchema, quizSchema } from "./schemas";

export interface ToolContext {
  provider: ProviderId;
  materialTitle: string;
  /** The material's extracted text (or its title and description when it has none). */
  materialText: string;
  signal?: AbortSignal;
}

const MAX_QUIZ_HISTORY = 60;

function documentMessage(ctx: ToolContext, text: string) {
  return { role: "user" as const, content: `Document title: ${ctx.materialTitle}\n\n<document>\n${text}\n</document>` };
}

function documentFor(ctx: ToolContext) {
  return sampleAcross(cleanExtractedText(ctx.materialText), PROVIDER_SETTINGS[ctx.provider].maxInputChars);
}

export async function mindMap(ctx: ToolContext): Promise<MindMapNode & z.infer<typeof mindMapSchema>> {
  return generateJson(mindMapSchema, {
    provider: ctx.provider,
    signal: ctx.signal,
    // A short structured outline: the fast models do it well, quicker and cheaper.
    tier: "fast",
    system: PROMPTS.mindmap(ctx.materialTitle),
    messages: [documentMessage(ctx, documentFor(ctx))],
  });
}

export async function concepts(ctx: ToolContext): Promise<Concept[]> {
  const result = await generateJson(conceptsSchema, {
    provider: ctx.provider,
    signal: ctx.signal,
    // A short list of terms and definitions: the fast models do it well, in a few seconds.
    tier: "fast",
    system: PROMPTS.concepts,
    messages: [documentMessage(ctx, documentFor(ctx))],
  });
  return result.concepts;
}

export interface QuizRequest {
  count: number;
  types: QuizType;
  excludeTopics: string[];
  previousQuestions: string[];
}

export interface QuizResult {
  questions: QuizQuestion[];
  estimatedTopics?: number;
}

/**
 * A quiz that avoids earlier topics and questions. Any question that repeats an
 * earlier one (or another in the same quiz) is dropped, and replacements are
 * asked for once.
 */
export async function quiz(ctx: ToolContext, request: QuizRequest): Promise<QuizResult> {
  const document = documentFor(ctx);
  const ask = async (count: number, excludeTopics: string[], previousQuestions: string[]) =>
    generateJson(quizSchema, {
      provider: ctx.provider,
      signal: ctx.signal,
      system: PROMPTS.quiz(
        count,
        {
          excludeTopics: excludeTopics.slice(-MAX_QUIZ_HISTORY),
          previousQuestions: previousQuestions.slice(-MAX_QUIZ_HISTORY),
        },
        request.types,
      ),
      messages: [documentMessage(ctx, document)],
    });

  const seen = new Set(request.previousQuestions.map(normaliseQuestion));
  const keepNew = (questions: QuizQuestion[]) =>
    questions.filter((q) => {
      const key = normaliseQuestion(q.question);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  const first = await ask(request.count, request.excludeTopics, request.previousQuestions);
  let questions = keepNew(first.questions).slice(0, request.count);
  if (questions.length < request.count) {
    const more = await ask(
      request.count - questions.length,
      [...request.excludeTopics, ...questions.map((q) => q.topic)],
      [...request.previousQuestions, ...first.questions.map((q) => q.question)],
    );
    questions = [...questions, ...keepNew(more.questions)].slice(0, request.count);
  }
  return { questions, estimatedTopics: first.estimatedTopics ?? undefined };
}
