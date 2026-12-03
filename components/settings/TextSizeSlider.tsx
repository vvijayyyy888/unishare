"use client";

import { useRef } from "react";
import { DEFAULT_TEXT_SIZE, TEXT_SIZES, textSizeIndex, textSizeStep, type TextSize } from "@/lib/settings";

const LAST = TEXT_SIZES.length - 1;
/** Where stop `i` sits on the track: the track has 0.75rem of room at each end for the thumb. */
const position = (i: number) => `calc(0.75rem + (100% - 1.5rem) * ${i / LAST})`;

/**
 * Text size, like macOS: a slider with five stops between a small and a large "A". Arrow keys move a
 * stop at a time, Home and End go to the ends; pointer or touch picks the nearest stop. Screen readers
 * hear the stop's name (aria-valuetext). The current name and "Reset to default" sit underneath.
 */
export default function TextSizeSlider({ value, onChange, labelId }: { value: TextSize; onChange: (size: TextSize) => void; labelId: string }) {
  const index = textSizeIndex(value);
  const label = TEXT_SIZES[index].label;
  const track = useRef<HTMLDivElement>(null);

  const choose = (i: number) => {
    if (i !== index) onChange(TEXT_SIZES[i].id);
  };
  const pick = (clientX: number) => {
    const box = track.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    const ratio = (clientX - box.left - 12) / Math.max(1, box.width - 24);
    choose(Math.round(Math.min(1, Math.max(0, ratio)) * LAST));
  };

  return (
    <div>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="w-4 text-center text-xs font-semibold text-muted">
          A
        </span>
        <div
          ref={track}
          role="slider"
          tabIndex={0}
          aria-labelledby={labelId}
          aria-valuemin={0}
          aria-valuemax={LAST}
          aria-valuenow={index}
          aria-valuetext={label}
          aria-orientation="horizontal"
          onKeyDown={(e) => {
            const next = textSizeStep(index, e.key);
            if (next === null) return;
            e.preventDefault();
            choose(next);
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            pick(e.clientX);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) pick(e.clientX);
          }}
          className="relative h-11 min-w-0 flex-1 cursor-pointer touch-pan-y rounded-full outline-none focus-visible:ring-2 focus-visible:ring-foreground"
        >
          <span aria-hidden="true" className="absolute inset-x-3 top-1/2 h-1 -translate-y-1/2 rounded-full bg-field-border" />
          {TEXT_SIZES.map((s, i) => (
            <span
              key={s.id}
              aria-hidden="true"
              className={`absolute top-1/2 h-2.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${i <= index ? "bg-primary" : "bg-field-border"}`}
              style={{ left: position(i) }}
            />
          ))}
          <span
            aria-hidden="true"
            className="absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-background shadow-sm transition-[left] duration-150 motion-reduce:transition-none"
            style={{ left: position(index) }}
          />
        </div>
        <span aria-hidden="true" className="w-6 text-center text-xl font-semibold text-muted">
          A
        </span>
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-medium" aria-hidden="true">
          {label}
        </p>
        <button type="button" onClick={() => onChange(DEFAULT_TEXT_SIZE)} disabled={value === DEFAULT_TEXT_SIZE} className="btn-ghost disabled:opacity-50">
          Reset to default
        </button>
      </div>
    </div>
  );
}
