"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import FilterCombobox, { type FilterOption } from "./FilterCombobox";

/** A pill in Browse's filter bar: outlined with the filter's name, filled with the choice once one is made. */
const pillClass = (set: boolean) =>
  `flex items-center rounded-full border text-sm font-medium transition-colors ${
    set ? "border-primary bg-primary text-on-primary hover:bg-primary-hover" : "border-field-border bg-field hover:bg-subtle"
  }`;

function Chevron() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="mr-3 h-4 w-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={`Remove filter: ${label}`} className="relative z-[1] mr-1 grid h-7 w-7 shrink-0 place-items-center rounded-full hover:bg-black/20">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    </button>
  );
}

/**
 * A filter you can search (University, Course, Professor). The pill opens a search box over itself,
 * with the options below; picking one, Escape or clicking elsewhere brings the pill back.
 */
export function SearchPill({
  name,
  searchLabel,
  value,
  removeLabel,
  onRemove,
  allLabel,
  load,
  loadKey,
  onClear,
}: {
  name: string;
  searchLabel: string;
  /** The current choice; null for "all". */
  value: string | null;
  /** How the choice reads on its remove button. */
  removeLabel: string;
  onRemove: () => void;
  allLabel: string;
  load: (query: string) => Promise<FilterOption[]>;
  loadKey: string;
  onClear: () => void;
}) {
  const inputId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (open) document.getElementById(inputId)?.focus();
  }, [open, inputId]);
  // A page kept in the background by Next.js comes back with the search box closed.
  useLayoutEffect(() => () => setOpen(false), []);

  /** Close, with the keyboard back on the pill. */
  function done() {
    button.current?.focus();
    setOpen(false);
  }

  return (
    <div className="relative">
      <div className={`${pillClass(value !== null)} ${open ? "opacity-0" : ""}`}>
        <button
          ref={button}
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={value === null ? name : `${name}: ${value}`}
          title={value ?? undefined}
          className={`flex min-w-0 items-center gap-1.5 rounded-full py-2 pl-4 ${value === null ? "" : "pr-1.5"}`}
        >
          <span className="max-w-[16rem] truncate">{value ?? name}</span>
          {value === null && <Chevron />}
        </button>
        {value !== null && <RemoveButton label={removeLabel} onClick={onRemove} />}
      </div>
      {open && (
        <div
          className="absolute left-0 top-0 z-30 w-72"
          onKeyDownCapture={(e) => e.key === "Escape" && done()}
          onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
        >
          <label htmlFor={inputId} className="sr-only">
            {searchLabel}
          </label>
          <FilterCombobox
            id={inputId}
            valueLabel={value}
            allLabel={allLabel}
            loadKey={loadKey}
            load={async (query) =>
              (await load(query)).map((option) => ({
                ...option,
                onSelect: () => {
                  option.onSelect();
                  done();
                },
              }))
            }
            onClear={() => {
              onClear();
              done();
            }}
          />
        </div>
      )}
    </div>
  );
}

/** A filter with a short list (Type): the pill with the device's own menu over it. */
export function SelectPill({
  name,
  label,
  value,
  onChange,
  children,
}: {
  /** Shown on the pill while nothing is chosen. */
  name: string;
  /** The menu's accessible name. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** The <option>s; the first one, with value "", clears the filter. */
  children: React.ReactNode;
}) {
  return (
    <div className={`relative has-[select:focus-visible]:ring-2 has-[select:focus-visible]:ring-focus ${pillClass(!!value)}`}>
      <span aria-hidden="true" className="py-2 pl-4 pr-1.5">
        {value || name}
      </span>
      {!value && <Chevron />}
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 w-full cursor-pointer appearance-none rounded-full text-foreground opacity-0">
        {children}
      </select>
      {value && <RemoveButton label={value} onClick={() => onChange("")} />}
    </div>
  );
}
