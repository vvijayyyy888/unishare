"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { activityStats, addDays, describeDay, formatDay, gridLabel, levelOf, monthLabels, WEEKS, weekLayout, type ActivityDay } from "@/lib/activity";
import { ACTIVITY_RANGES, useActivityRange } from "@/lib/activity-range";
import "./activity.css";

const WEEKDAYS = [["Mon", 1], ["Wed", 3], ["Fri", 5]] as const;
/** Arrow keys: a column is a week, a row is a day. */
const STEPS: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };

/** The day whose tooltip shows, where its cell is, and whether the keyboard chose it. */
type Tip = { day: string; x: number; y: number; across: number; spoken: boolean };

const dayAt = (target: EventTarget) => (target as HTMLElement).dataset.day;

/**
 * Keeps month names whole as the weeks scroll: a month whose first week is out of sight on the left
 * is named at the left edge, if the next name leaves room, and otherwise not at all. A name that
 * would run past the right edge is left out.
 */
function placeMonths(area: HTMLElement | null) {
  if (!area) return;
  const names = [...area.querySelectorAll<HTMLElement>(".heat-month > span")];
  for (const name of names) name.style.transform = "";
  const seen = area.getBoundingClientRect();
  const start = seen.left + 3; // the grid's padding
  const boxes = names.map((name) => name.getBoundingClientRect());
  names.forEach((name, i) => {
    const shift = start - boxes[i].left;
    const room = shift <= 0.5 || (boxes[i + 1]?.left ?? Infinity) - start >= boxes[i].width + 4;
    const fits = room && boxes[i].right <= seen.right + 0.5;
    name.style.visibility = fits ? "" : "hidden";
    if (fits && shift > 0.5) name.style.transform = `translateX(${shift}px)`;
  });
}

/**
 * The signed-in user's own study activity: a square for each day (weeks across, Sunday to
 * Saturday down) with active days and streaks. Half a year or a whole one; weeks that don't fit
 * the card scroll sideways. Everything comes from the server with the page.
 */
export default function ActivityCard({ days, today }: { days: ActivityDay[]; today: string }) {
  const totals = new Map(days.map((d) => [d.day, d.total]));
  const year = weekLayout(today);
  const [range, setRange] = useActivityRange();
  const columns = year.slice(WEEKS - range.weeks);
  const stats = activityStats(days, today);
  const listed = days.filter((d) => d.total > 0 && d.day >= year[0][0]! && d.day <= today);
  const [tip, setTip] = useState<Tip | null>(null);
  const box = useRef<HTMLDivElement>(null);
  /** The part that scrolls: the month names and the squares. */
  const area = useRef<HTMLDivElement>(null);
  const rangeName = useId();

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

  useLayoutEffect(() => placeMonths(area.current), [range.weeks, today]);
  useEffect(() => {
    const scroller = area.current;
    if (!scroller) return;
    const observer = new ResizeObserver(() => placeMonths(scroller));
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  function show(day: string, spoken = false) {
    const element = box.current?.querySelector<HTMLElement>(`[data-day="${day}"]`);
    if (!element || !box.current || !area.current) return;
    const cell = element.getBoundingClientRect();
    const outer = box.current.getBoundingClientRect();
    const seen = area.current.getBoundingClientRect();
    // Scrolled out of sight: nothing to point at.
    if (cell.right < seen.left || cell.left > seen.right) return setTip(null);
    const x = cell.left - outer.left + cell.width / 2;
    setTip({ day, x, y: cell.top - outer.top, across: x / outer.width, spoken });
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") return setTip(null);
    const first = columns[0][0]!;
    const step = STEPS[event.key];
    let next = event.key === "Home" ? first : event.key === "End" ? today : step ? addDays(tip?.day ?? today, step) : null;
    if (!next) return;
    event.preventDefault();
    if (next < first) next = first;
    if (next > today) next = today;
    // The week may be scrolled out of sight.
    box.current?.querySelector(`[data-day="${next}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    show(next, true);
  }

  function choose(id: (typeof ACTIVITY_RANGES)[number]["id"]) {
    setTip(null);
    // Position 0 is the latest week, as the area scrolls from the right (activity.css).
    if (area.current) area.current.scrollLeft = 0;
    setRange(id);
  }

  return (
    <section aria-labelledby="home-activity" className="panel glass-card p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id="home-activity" className="text-lg font-semibold tracking-tight">
          Activity
        </h2>
        <fieldset className="inline-flex shrink-0 rounded-full border border-border bg-card p-1">
          <legend className="sr-only">Time shown</legend>
          {ACTIVITY_RANGES.map((r) => (
            <label
              key={r.id}
              className={`grid h-8 cursor-pointer place-items-center whitespace-nowrap rounded-full px-3 text-sm font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-focus ${
                range.id === r.id ? "bg-primary text-on-primary" : "text-muted hover:text-foreground"
              }`}
            >
              <input type="radio" name={rangeName} value={r.id} checked={range.id === r.id} onChange={() => choose(r.id)} className="sr-only" />
              {r.label}
            </label>
          ))}
        </fieldset>
      </div>

      <dl className="mt-5 grid grid-cols-3 gap-3">
        {(
          [
            ["Active days this year", stats.thisYear],
            ["Current streak", stats.current],
            ["Longest streak", stats.longest],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse justify-end">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="text-[2rem] font-semibold leading-tight tracking-tight">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="heat mt-6">
        <div ref={box} className="heat-body relative">
          <div aria-hidden="true" className="heat-weekdays">
            {WEEKDAYS.map(([name, row]) => (
              <span key={name} style={{ gridRow: row + 2 }}>
                {name}
              </span>
            ))}
          </div>
          <div className="heat-window">
            <div
              ref={area}
              role="img"
              tabIndex={0}
              aria-label={gridLabel(days, today, range.weeks, stats.current)}
              className="heat-scroll rounded-md"
              onScroll={() => {
                placeMonths(area.current);
                if (tip) show(tip.day, tip.spoken);
              }}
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
              <div className="heat-grid" style={{ "--weeks": range.weeks } as CSSProperties}>
                {monthLabels(columns).map(({ column, label }) => (
                  // A name over the last columns grows leftwards, so it isn't cut at the end.
                  <span key={`${range.id}-${column}`} className={column >= range.weeks - 2 ? "heat-month heat-month-end" : "heat-month"} style={{ gridColumn: column + 1 }}>
                    <span>{label}</span>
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
                          className="heat-cell"
                          style={{ gridColumn: column + 1, gridRow: row + 2 }}
                        />
                      ),
                  ),
                )}
              </div>
            </div>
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
        <div aria-hidden="true" className="mt-3 flex items-center justify-end gap-1 text-[0.8125rem] text-muted">
          <span className="mr-1">Less</span>
          {[0, 1, 2, 3, 4].map((level) => (
            <span key={level} data-level={level} className="heat-key" />
          ))}
          <span className="ml-1">More</span>
        </div>
      </div>

      {stats.inGrid === 0 && (
        <div className="mt-3">
          <p className="text-[0.9375rem]">Your activity will show up here as you study.</p>
          <p className="mt-1 text-[0.8125rem] text-muted">Open a material or ask the tutor to light up your first day.</p>
        </div>
      )}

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
    </section>
  );
}
