"use client";

import { useCallback, useSyncExternalStore } from "react";
import { AiError, type AiErrorCode } from "./ai/errors";
import { refreshAiUsage } from "./ai-usage";

// State of each study tool (summary, quiz, mind map, core concepts) per
// material, kept outside the components: switching tabs keeps results and
// running generations, and nothing ever starts by itself. A generation starts
// only from `startGeneration` (a Generate click); `lookupSaved` only reads a
// saved result and never calls the AI.

export type StudyToolId = "summary" | "quiz" | "mindmap" | "concepts";

export interface Shown<T> {
  result: T;
  /** Which options produced it (see study-options). */
  optionsId: string;
  /** Loaded from the saved results, not generated just now. */
  saved: boolean;
}

export interface ToolRun<T = unknown> {
  shown: Shown<T> | null;
  /** Saved results looked up this session, by options (null: none saved). */
  checked: Map<string, Shown<T> | null>;
  /** Options being looked up right now. */
  checking: string | null;
  running: {
    optionsId: string;
    regenerate: boolean;
    controller: AbortController;
    progress: string | null;
    partial: unknown;
  } | null;
  /** `partial`: what was already on screen when a streamed generation failed (kept, shown as interrupted). */
  error: { message: string; code?: AiErrorCode; partial?: unknown } | null;
  notice: string | null;
  /** The options of a result generated just now, in this session (its panel says "Done"). */
  finished: string | null;
  /** Lookups need a login: the tab says so instead of offering Generate. */
  loginRequired: boolean;
  version: number;
}

const runs = new Map<string, ToolRun>();
const listeners = new Map<string, Set<() => void>>();
const keyOf = (materialId: string, tool: StudyToolId) => `${materialId}|${tool}`;

function getRun<T>(key: string): ToolRun<T> {
  let run = runs.get(key);
  if (!run) {
    run = { shown: null, checked: new Map(), checking: null, running: null, error: null, notice: null, finished: null, loginRequired: false, version: 0 };
    runs.set(key, run);
  }
  return run as ToolRun<T>;
}

function update<T>(key: string, patch: Partial<ToolRun<T>>) {
  const run = getRun<T>(key);
  // A new object (the old one stays as React saw it), so useSyncExternalStore sees the change.
  runs.set(key, { ...run, ...patch, version: run.version + 1 } as ToolRun);
  listeners.get(key)?.forEach((l) => l());
}

export function useToolRun<T>(materialId: string, tool: StudyToolId): ToolRun<T> {
  const key = keyOf(materialId, tool);
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key)!.add(listener);
      return () => listeners.get(key)?.delete(listener);
    },
    [key],
  );
  return useSyncExternalStore(subscribe, () => getRun<T>(key), () => getRun<T>(key));
}

/**
 * Show the saved result for these options, if there is one (once per session
 * per options; later calls reuse the answer). Never calls the AI.
 */
export async function lookupSaved<T>(
  materialId: string,
  tool: StudyToolId,
  optionsId: string,
  lookup: (signal: AbortSignal) => Promise<T | null>,
  onShow?: (shown: Shown<T>) => void,
) {
  const key = keyOf(materialId, tool);
  const run = getRun<T>(key);
  if (run.checked.has(optionsId)) {
    const known = run.checked.get(optionsId);
    if (known && !run.running && run.shown?.optionsId !== optionsId) {
      update<T>(key, { shown: known, error: null });
      onShow?.(known);
    }
    return;
  }
  if (run.checking === optionsId || run.loginRequired) return;
  update<T>(key, { checking: optionsId });
  try {
    const result = await lookup(new AbortController().signal);
    const shown = result ? { result, optionsId, saved: true } : null;
    getRun<T>(key).checked.set(optionsId, shown);
    const now = getRun<T>(key);
    // Still the options on screen, and nothing generating: show it.
    if (shown && !now.running) {
      update<T>(key, { shown, checking: null, error: null });
      onShow?.(shown);
    } else update<T>(key, { checking: null });
  } catch (err) {
    const login = err instanceof AiError && err.code === "unauthenticated";
    update<T>(key, { checking: null, loginRequired: login });
  }
}

/**
 * Generate (or regenerate) on an explicit click. Ignored while one is already
 * running for this tool, so double clicks can't start two. Cancel aborts the
 * request; the server then stops and doesn't count the use.
 */
export async function startGeneration<T>(
  materialId: string,
  tool: StudyToolId,
  options: {
    optionsId: string;
    regenerate: boolean;
    /** False for results that aren't a saved combination (the quiz's "new concepts" follow-up). */
    remember?: boolean;
    run: (
      signal: AbortSignal,
      report: (update: { progress?: string | null; partial?: unknown }) => void,
    ) => Promise<{ result: T | null; cached: boolean }>;
    onShow?: (shown: Shown<T>) => void;
    /** A result came back empty (e.g. no questions left). */
    onEmpty?: () => void;
  },
) {
  const key = keyOf(materialId, tool);
  if (getRun<T>(key).running) return;
  const controller = new AbortController();
  update<T>(key, {
    running: { optionsId: options.optionsId, regenerate: options.regenerate, controller, progress: null, partial: null },
    error: null,
    notice: null,
    finished: null,
  });
  const report = (u: { progress?: string | null; partial?: unknown }) => {
    const running = getRun<T>(key).running;
    if (running?.controller === controller) update<T>(key, { running: { ...running, ...u } });
  };
  try {
    const { result, cached } = await options.run(controller.signal, report);
    if (!result) {
      update<T>(key, { running: null });
      options.onEmpty?.();
      return;
    }
    const shown: Shown<T> = { result, optionsId: options.optionsId, saved: cached };
    if (options.remember !== false) getRun<T>(key).checked.set(options.optionsId, shown);
    update<T>(key, { running: null, shown, finished: options.optionsId });
    options.onShow?.(shown);
  } catch (err) {
    if (controller.signal.aborted) {
      update<T>(key, { running: null, notice: "Cancelled. Nothing was generated, and it didn't count as a use." });
    } else {
      // A streamed generation that stopped part-way keeps what is already on screen.
      const partial = getRun<T>(key).running?.partial;
      update<T>(key, {
        running: null,
        error: {
          message: err instanceof AiError ? err.message : "Something went wrong with the AI. Please try again.",
          code: err instanceof AiError ? err.code : undefined,
          ...(partial ? { partial } : {}),
        },
      });
    }
  } finally {
    void refreshAiUsage();
  }
}

/**
 * `fn` at most once per animation frame, however often the returned function is called: streamed
 * output updates the screen once per frame, not once per piece. `flush()` runs it at once instead.
 */
export function perFrame(fn: () => void): (() => void) & { flush: () => void } {
  let frame: number | null = null;
  const run = () => {
    frame = null;
    fn();
  };
  const schedule = () => {
    if (frame === null) frame = requestAnimationFrame(run);
  };
  return Object.assign(schedule, {
    flush() {
      if (frame !== null) cancelAnimationFrame(frame);
      run();
    },
  });
}

export function cancelGeneration(materialId: string, tool: StudyToolId) {
  getRun(keyOf(materialId, tool)).running?.controller.abort(new DOMException("Cancelled", "AbortError"));
}

export function clearToolMessage(materialId: string, tool: StudyToolId) {
  update(keyOf(materialId, tool), { error: null, notice: null });
}
