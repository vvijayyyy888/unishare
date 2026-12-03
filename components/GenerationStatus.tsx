export type GenerationState = "starting" | "writing" | "done" | "interrupted";

const LABELS: Record<GenerationState, string> = {
  starting: "Starting…",
  writing: "Writing…",
  done: "Done",
  interrupted: "Interrupted",
};

/**
 * The status line of a streamed generation (summary, quiz): Starting (nothing written yet), Writing,
 * Done or Interrupted, with an optional detail ("Reading section 2 of 5…", "3 so far"). It keeps its
 * place while the state changes. Not a live region on purpose: it changes too often to be read out;
 * each panel announces the start and the end once instead. No animation with reduced motion.
 */
export default function GenerationStatus({
  state,
  label = LABELS[state],
  detail,
  warn = false,
}: {
  state: GenerationState;
  label?: string;
  detail?: string | null;
  /** The detail is a problem (e.g. "The AI is busy…"). */
  warn?: boolean;
}) {
  const alert = warn || state === "interrupted";
  return (
    <div
      data-state={state}
      className={`flex min-h-11 items-center gap-3 rounded-2xl border px-4 py-2 text-sm ${alert ? "border-danger-border bg-danger-soft" : "border-border"}`}
    >
      <span aria-hidden="true" className="grid h-4 w-4 shrink-0 place-items-center">
        {state === "starting" && <span className="h-4 w-4 rounded-full border-2 border-foreground/20 border-t-foreground motion-safe:animate-spin" />}
        {state === "writing" && <span className="h-2.5 w-2.5 rounded-full bg-foreground motion-safe:animate-pulse" />}
        {state === "done" && <Glyph d="m5 12.5 4.5 4.5L19 7.5" />}
        {state === "interrupted" && <Glyph d="M12 8v5m0 3.5v.5M10.3 3.9 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />}
      </span>
      <span className="shrink-0 font-medium">{label}</span>
      {detail && <span className={`min-w-0 ${alert ? "text-foreground" : "text-muted"}`}>{detail}</span>}
    </div>
  );
}

function Glyph({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
