"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { activityStats, addDays, describeDay, formatDay, gridLabel, levelOf, monthLabels, SMALL_WEEKS, WEEKS, weekLayout, type ActivityDay } from "@/lib/activity";
import "./activity.css";

/** The first column shown under 1024 px. */
const FIRST_SMALL = WEEKS - SMALL_WEEKS;
const WEEKDAYS = [["Mon", 1], ["Wed", 3], ["Fri", 5]] as const;
/** Arrow keys: a column is a week, a row is a day. */
const STEPS: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };

/** The day whose tooltip shows, where its cell is, and whether the keyboard chose it. */
type Tip = { day: string; x: number; y: number; across: number; spoken: boolean };

const cell = (column: number, row: number) => ({ "--col": column, gridRow: row + 2 }) as CSSProperties;
const dayAt = (target: EventTarget) => (target as HTMLElement).dataset.day;

/** Tailwind's lg: from here up the whole year shows, below it half (activity.css). */
const WIDE = "(min-width: 64rem)";
function watchWidth(changed: () => void) {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
}
const isWide = () => window.matchMedia(WIDE).matches;

/**
 * The signed-in user's own study activity: a square for each day (weeks across, Sunday to
 * Saturday down) with active days and streaks. Everything comes from the server with the page.
 */
export default function ActivityCard({ days, today }: { days: ActivityDay[]; today: string }) {
  const totals = new Map(days.map((d) => [d.day, d.total]));
  const columns = weekLayout(today);
  const stats = activityStats(days, today);
  const listed = days.filter((d) => d.total > 0 && d.day >= columns[0][0]! && d.day <= today);
  const [tip, setTip] = useState<Tip | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // Which grid is on screen, for its label (the server writes it for the whole year).
  const wide = useSyncExternalStore(watchWidth, isWide, () => true);

  // A tap or click anywhere else closes the tooltip.
  const open = tip !== null;
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setTip(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  function show(day: string, spoken = false) {
    const element = box.current?.querySelector<HTMLElement>(`[data-day="${day}"]`);
    if (!element || !box.current) return;
    const x = element.offsetLeft + element.offsetWidth / 2;
    setTip({ day, x, y: element.offsetTop, across: x / box.current.offsetWidth, spoken });
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") return setTip(null);
    const first = columns[wide ? 0 : FIRST_SMALL][0]!;
    const step = STEPS[event.key];
    let next = event.key === "Home" ? first : event.key === "End" ? today : step ? addDays(tip?.day ?? today, step) : null;
    if (!next) return;
    event.preventDefault();
    if (next < first) next = first;
    show(next > today ? today : next, true);
  }

  const months = (from: number, className: string) =>
    monthLabels(columns.slice(from)).map(({ column, label }, i, all) => (
      <span
        key={`${from}-${column}`}
        // heat-month-alt: left out when the card is too narrow for every name (counted from this month back).
        className={`heat-month ${className} ${(all.length - 1 - i) % 2 ? "heat-month-alt" : ""} ${column + from >= WEEKS - 2 ? "heat-month-end" : ""}`}
        style={{ "--col": column + from } as CSSProperties}
      >
        {label}
      </span>
    ));

  return (
    <div className="panel glass-card p-4 lg:p-3 xl:p-4">
      <dl className="grid grid-cols-3 gap-3">
        {(
          [
            ["Active days this year", stats.thisYear],
            ["Current streak", stats.current],
            ["Longest streak", stats.longest],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse justify-end">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="text-2xl font-semibold tracking-tight">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="heat mt-4">
        <div ref={box} className="relative">
          <div
            role="img"
            tabIndex={0}
            aria-label={gridLabel(days, today, wide ? WEEKS : SMALL_WEEKS, stats.current)}
            className="heat-grid rounded-md"
            onPointerMove={(e) => {
              const day = e.pointerType === "mouse" ? dayAt(e.target) : undefined;
              if (day && day !== tip?.day) show(day);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") setTip(null);
            }}
            onClick={(e) => {
              const day = dayAt(e.target);
              if (day) show(day);
            }}
            onFocus={(e) => {
              if (e.target.matches(":focus-visible")) show(tip?.day ?? today, true);
            }}
            onBlur={() => setTip(null)}
            onKeyDown={onKeyDown}
          >
            {months(0, "heat-wide")}
            {months(FIRST_SMALL, "heat-narrow")}
            {WEEKDAYS.map(([name, row]) => (
              <span key={name} className="heat-weekday" style={{ gridRow: row + 2 }}>
                {name}
              </span>
            ))}
            {columns.map((week, column) =>
              week.map(
                (day, row) =>
                  day && (
                    <span
                      key={day}
                      data-day={day}
                      data-level={levelOf(totals.get(day) ?? 0)}
                      data-today={day === today || undefined}
                      data-active={tip?.day === day || undefined}
                      className={column < FIRST_SMALL ? "heat-cell heat-older" : "heat-cell"}
                      style={cell(column, row)}
                    />
                  ),
              ),
            )}
          </div>
          {tip && (
            <div aria-hidden="true" className="heat-tip" style={{ left: tip.x, top: tip.y, transform: `translate(${-100 * tip.across}%, calc(-100% - 6px))` }}>
              {describeDay(tip.day, totals.get(tip.day) ?? 0)}
            </div>
          )}
        </div>
        <p aria-live="polite" className="sr-only">
          {tip?.spoken ? describeDay(tip.day, totals.get(tip.day) ?? 0) : ""}
        </p>
        <div aria-hidden="true" className="mt-3 flex items-center justify-end gap-1 text-xs text-muted">
          <span className="mr-0.5">Less</span>
          {[0, 1, 2, 3, 4].map((level) => (
            <span key={level} data-level={level} className="heat-key" />
          ))}
          <span className="ml-0.5">More</span>
        </div>
      </div>

      {stats.inGrid === 0 && <p className="mt-3 text-sm text-muted">Your activity will show up here as you study.</p>}

      {/* The same numbers for screen readers. The wrapper hides it: a table won't shrink to a pixel itself. */}
      <div className="sr-only">
        <table>
          <caption>{listed.length ? `Activity by day over the last ${WEEKS} weeks. Days that aren't listed had none.` : `No activity in the last ${WEEKS} weeks.`}</caption>
          {listed.length > 0 && (
            <>
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  <th scope="col">Activities</th>
                </tr>
              </thead>
              <tbody>
                {listed.map((d) => (
                  <tr key={d.day}>
                    <th scope="row">{formatDay(d.day)}</th>
                    <td>{d.total}</td>
                  </tr>
                ))}
              </tbody>
            </>
          )}
        </table>
      </div>
    </div>
  );
}
