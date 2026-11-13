import "server-only";

export interface TimedStep {
  step: string;
  ms: number;
  /** Start, relative to the beginning of the request (parallel steps overlap). */
  startMs: number;
}

/**
 * Times the steps of one AI request and logs each one ("[timing] summary 1a2b3c4d
 * load material: 182ms"), so slow steps show up in the server log.
 */
export class StepTimer {
  private readonly t0 = performance.now();
  readonly steps: TimedStep[] = [];

  constructor(
    private readonly label: string,
    private readonly id: string,
  ) {}

  async time<T>(step: string, fn: () => Promise<T> | T): Promise<T> {
    const start = performance.now();
    try {
      return await fn();
    } finally {
      this.record(step, performance.now() - start, start - this.t0);
    }
  }

  record(step: string, ms: number, startMs = performance.now() - this.t0 - ms) {
    const entry = { step, ms: Math.round(ms), startMs: Math.round(startMs) };
    this.steps.push(entry);
    console.log(`[timing] ${this.label} ${this.id.slice(0, 8)} ${step}: ${entry.ms}ms`);
  }

  elapsed() {
    return Math.round(performance.now() - this.t0);
  }

  /** Log the total once the request is finished. */
  finish(outcome: string) {
    console.log(`[timing] ${this.label} ${this.id.slice(0, 8)} TOTAL ${this.elapsed()}ms (${outcome})`);
  }

  /** Development only: the steps, for tools and tests (never sent in production). */
  forResponse() {
    return process.env.NODE_ENV === "production" ? undefined : { steps: this.steps, totalMs: this.elapsed() };
  }
}
