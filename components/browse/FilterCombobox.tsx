"use client";

import { useEffect, useState } from "react";
import Combobox, { type ComboOption } from "../Combobox";

export interface FilterOption {
  key: string;
  label: string;
  detail?: string;
  onSelect: () => void;
}

/**
 * A Browse filter you can search (University, Course, Professor). It shows the
 * current choice; typing searches the options, and "All …" clears it. Nothing
 * changes until an option is picked.
 */
export default function FilterCombobox({
  id,
  valueLabel,
  allLabel,
  load,
  loadKey,
  onClear,
  describedBy,
}: {
  id: string;
  /** The current choice; null for "all". */
  valueLabel: string | null;
  allLabel: string;
  /** Options for what's typed ("" when nothing is). */
  load: (query: string) => Promise<FilterOption[]>;
  /** What the options depend on besides the query (e.g. the university, for courses). */
  loadKey: string;
  onClear: () => void;
  describedBy?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [results, setResults] = useState<{ key: string; options: FilterOption[]; error?: string } | null>(null);

  const shown = editing ? text : (valueLabel ?? "");
  // While editing: what's typed, or "" (the top options) when the current choice is still shown.
  const query = editing ? (text === (valueLabel ?? "") ? "" : text.trim()) : null;
  const requestKey = query === null ? null : `${loadKey}|${query}`;

  useEffect(() => {
    if (requestKey === null || query === null) return;
    let cancelled = false;
    const timer = setTimeout(
      () => {
        load(query)
          .then((options) => !cancelled && setResults({ key: requestKey, options }))
          .catch((err) => !cancelled && setResults({ key: requestKey, options: [], error: err instanceof Error ? err.message : "Couldn't load options." }));
      },
      query ? 150 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // `load` is a new function each render; requestKey covers everything it depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  const current = results?.key === requestKey ? results : null;
  const options: ComboOption[] = [];
  if (valueLabel) {
    options.push({
      key: "__all",
      action: true,
      label: allLabel,
      onSelect: () => {
        setEditing(false);
        onClear();
      },
    });
  }
  for (const option of current?.options ?? []) {
    options.push({
      key: option.key,
      label: option.label,
      detail: option.detail,
      onSelect: () => {
        setEditing(false);
        option.onSelect();
      },
    });
  }

  return (
    <Combobox
      id={id}
      value={shown}
      onValueChange={(next) => {
        setText(next);
        setEditing(true);
      }}
      options={options}
      loading={requestKey !== null && !current}
      emptyText={current?.error ?? (query ? "No matches." : undefined)}
      placeholder={allLabel}
      describedBy={describedBy}
      onFocus={() => {
        setText(valueLabel ?? "");
        setEditing(true);
      }}
      onBlur={() => setEditing(false)}
      selectOnFocus
      className="rounded-full px-4"
    />
  );
}
