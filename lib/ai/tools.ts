import "server-only";
import type { z } from "zod";
import { normaliseQuestion } from "../ai-placeholder";
import { cleanExtractedText } from "../clean-text";
import type { QuizType } from "../study-options";
import type { Concept, MindMapNode, QuizQuestion } from "../types";
import { PROVIDER_SETTINGS, type ProviderId } from "./config";
import { sampleAcross } from "./context";
import { generateJson, streamJson } from "./json";
import { jsonArrayItems } from "./json-items";
import { PROMPTS } from "./prompts";
import { canStreamJson } from "./provider";
import { conceptsSchema, mindMapSchema, quizQuestionSchema, quizSchema } from "./schemas";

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
 *
 * With `onQuestion`, the answer is streamed and each question is passed on as
 * soon as its JSON object is complete, if it passes the question schema and
 * isn't a repeat (the same rules as the finished quiz). The finished quiz is
 * still checked as a whole, as before, and is what the caller saves and shows
 * in the end. (A provider that can't stream JSON answers all at once.)
 */
export async function quiz(ctx: ToolContext, request: QuizRequest, onQuestion?: (question: QuizQuestion) => void): Promise<QuizResult> {
  const document = documentFor(ctx);
  const shownKeys = new Set(request.previousQuestions.map(normaliseQuestion));
  let shown = 0;
  const showIfValid = (item: unknown) => {
    const parsed = quizQuestionSchema.safeParse(item);
    if (!parsed.success || shown >= request.count) return;
    const key = normaliseQuestion(parsed.data.question);
    if (shownKeys.has(key)) return;
    shownKeys.add(key);
    shown++;
    onQuestion?.(parsed.data);
  };
  const ask = async (count: number, excludeTopics: string[], previousQuestions: string[]) => {
    const options = {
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
    };
    if (!onQuestion || !canStreamJson(ctx.provider)) return generateJson(quizSchema, options);
    const questions = jsonArrayItems("questions");
    return streamJson(quizSchema, options, (text) => questions.push(text).forEach(showIfValid));
  };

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
