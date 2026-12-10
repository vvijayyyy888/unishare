"use client";

import { Fragment, useId, useState } from "react";

export interface ComboOption {
  key: string;
  label: React.ReactNode;
  /** Muted text after the label, e.g. "3 materials". */
  detail?: React.ReactNode;
  /** A command ("Add …", "Not for a specific course") rather than a match. */
  action?: boolean;
  /** A heading shown above the first option of each group ("Courses", "Professors"…). */
  group?: string;
  onSelect: () => void;
}

/**
 * A text input with a list of suggestions (WAI-ARIA combobox pattern). The
 * parent owns the text and the options; this handles the list: arrow keys
 * move, Enter picks, Escape closes, and clicks keep focus in the input.
 */
export default function Combobox({
  id,
  value,
  onValueChange,
  options,
  loading = false,
  emptyText,
  placeholder,
  invalid,
  describedBy,
  disabled,
  onFocus,
  onBlur,
  className = "",
  selectOnFocus = false,
  ariaLabel,
  onSubmit,
}: {
  id: string;
  value: string;
  onValueChange: (text: string) => void;
  options: ComboOption[];
  loading?: boolean;
  /** Shown in the list when there are no options. */
  emptyText?: string;
  placeholder?: string;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  className?: string;
  /** Select the text on focus, so typing replaces the current choice (filters). */
  selectOnFocus?: boolean;
  /** The input's name when there's no <label> for it. */
  ariaLabel?: string;
  /** Enter was pressed with no list open (a pick goes to the option). */
  onSubmit?: () => void;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // A new list of options starts at the first one.
  const keys = options.map((o) => o.key).join("|");
  const [shownKeys, setShownKeys] = useState(keys);
  if (keys !== shownKeys) {
    setShownKeys(keys);
    setActive(0);
  }

  const showList = open && !disabled && (options.length > 0 || loading || !!emptyText);
  const optionId = (i: number) => `${listId}-option-${i}`;

  function choose(option: ComboOption) {
    setOpen(false);
    option.onSelect();
  }

  function moveTo(i: number) {
    setActive(i);
    document.getElementById(optionId(i))?.scrollIntoView({ block: "nearest" });
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    const n = options.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) setOpen(true);
      if (n) moveTo(open ? (active + (e.key === "ArrowDown" ? 1 : -1) + n) % n : 0);
    } else if (e.key === "Enter") {
      if (showList && options[active]) {
        e.preventDefault();
        choose(options[active]);
      } else if (!e.nativeEvent.isComposing) {
        onSubmit?.();
      }
    } else if (e.key === "Escape") {
      if (showList) {
        // Close the list only (not a dialog around it).
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <input
        id={id}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && options[active] ? optionId(active) : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        aria-label={ariaLabel}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onValueChange(e.target.value);
          setOpen(true);
        }}
        onFocus={(e) => {
          setOpen(true);
          if (selectOnFocus) e.currentTarget.select();
          onFocus?.();
        }}
        onBlur={() => {
          setOpen(false);
          onBlur?.();
        }}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className={`field ${invalid ? "border-danger-border" : ""} ${disabled ? "cursor-not-allowed opacity-60" : ""} ${className}`}
      />
      <span className="sr-only" aria-live="polite">
        {showList ? (loading ? "Searching" : `${options.length} ${options.length === 1 ? "suggestion" : "suggestions"}`) : ""}
      </span>
      {showList && (
        <ul id={listId} role="listbox" className="glass-float absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-2xl border border-border p-1.5">
          {options.map((option, i) => (
            <Fragment key={option.key}>
              {option.group && option.group !== options[i - 1]?.group && (
                <li role="presentation" aria-hidden="true" className="px-3 pb-1 pt-2.5 text-[0.7rem] font-semibold uppercase tracking-wide text-muted first:pt-1">
                  {option.group}
                </li>
              )}
              <li
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                // Keep focus in the input; the click picks the option.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(option)}
                onMouseMove={() => i !== active && setActive(i)}
                className={`flex cursor-pointer items-baseline gap-2 rounded-xl px-3 py-2 text-sm ${i === active ? "bg-subtle" : ""} ${
                  option.action ? "font-medium" : ""
                }`}
              >
                <span className="min-w-0 flex-1 break-words">{option.label}</span>
                {option.detail && <span className="max-w-[45%] shrink-0 truncate text-right text-xs text-muted">{option.detail}</span>}
              </li>
            </Fragment>
          ))}
          {loading && (
            <li role="presentation" className="flex items-center gap-2 px-3 py-2 text-sm text-muted">
              <span aria-hidden="true" className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
              Searching…
            </li>
          )}
          {!loading && !options.length && emptyText && (
            <li role="presentation" className="px-3 py-2 text-sm text-muted">
              {emptyText}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
