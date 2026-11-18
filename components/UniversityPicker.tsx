"use client";

import { useEffect, useState } from "react";
import {
  addUniversity,
  hasHangul,
  searchUniversities,
  textKey,
  universityLabel,
  type UniversityChoice,
  type UniversityOption,
} from "@/lib/courses";
import { createClient } from "@/lib/supabase/client";
import Combobox, { type ComboOption } from "./Combobox";

/**
 * Search the university list in Korean or English ("경성대", "Kyungsung",
 * "KAIST"). A university that isn't listed can be added: right away when
 * signed in ("now"), or with the new account at sign-up ("later").
 */
export default function UniversityPicker({
  id,
  value,
  onChange,
  addMode = "now",
  invalid,
  describedBy,
  placeholder = "Search in Korean or English, e.g. 경성대 or Kyungsung",
}: {
  id: string;
  value: UniversityChoice | null;
  onChange: (university: UniversityChoice | null) => void;
  addMode?: "now" | "later";
  invalid?: boolean;
  describedBy?: string;
  placeholder?: string;
}) {
  const label = value ? universityLabel(value) : "";
  const [text, setText] = useState(label);
  // Show the chosen university when it changes from outside (the profile loads, the form resets).
  const [shown, setShown] = useState(label);
  if (label !== shown) {
    setShown(label);
    setText(label);
  }
  const [focused, setFocused] = useState(false);
  const [results, setResults] = useState<{ query: string; list: UniversityOption[]; error?: string } | null>(null);
  const [adding, setAdding] = useState<{ name: string; nameKo: string; busy: boolean; error?: string } | null>(null);

  // Suggestions while choosing (nothing chosen yet): the query as typed, or the busiest universities.
  const query = value || !focused ? null : text.trim();
  useEffect(() => {
    if (query === null) return;
    let cancelled = false;
    const timer = setTimeout(
      () => {
        searchUniversities(createClient(), query, 8)
          .then((list) => !cancelled && setResults({ query, list }))
          .catch((err) => !cancelled && setResults({ query, list: [], error: err instanceof Error ? err.message : "Search failed." }));
      },
      query ? 150 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const current = results && results.query === query ? results : null;
  const loading = query !== null && !current;

  function choose(u: UniversityOption | UniversityChoice) {
    const next = universityLabel(u);
    setText(next);
    setShown(next);
    setAdding(null);
    onChange({ id: u.id, name: u.name, nameKo: u.nameKo ?? null });
  }

  function startAdding(typed: string) {
    setAdding(hasHangul(typed) ? { name: "", nameKo: typed, busy: false } : { name: typed, nameKo: "", busy: false });
  }

  async function add() {
    if (!adding) return;
    const name = adding.name.trim() || adding.nameKo.trim();
    if (name.length < 2) return setAdding({ ...adding, error: "Enter the university's name." });
    setAdding({ ...adding, busy: true, error: undefined });
    try {
      choose(await addUniversity(createClient(), name, adding.nameKo));
    } catch (err) {
      setAdding({ ...adding, busy: false, error: err instanceof Error ? err.message : "Couldn't add the university." });
    }
  }

  const typed = text.trim();
  const options: ComboOption[] = (current?.list ?? []).map((u) => ({
    key: u.id,
    label: universityLabel(u),
    detail: !u.verified ? "added by a student" : u.materials ? `${u.materials} ${u.materials === 1 ? "material" : "materials"}` : undefined,
    onSelect: () => choose(u),
  }));
  // Offer a new university only once the text isn't (the start of) a listed name: "경성" is on its way to 경성대학교.
  const typedKey = textKey(typed);
  const listed = current?.list.some((u) => textKey(u.name).startsWith(typedKey) || (!!u.nameKo && textKey(u.nameKo).startsWith(typedKey)));
  if (current && !current.error && typed.length >= 2 && !listed) {
    options.push({
      key: "add",
      action: true,
      label: addMode === "now" ? `Add “${typed}” as a new university…` : `Use “${typed}” (not in the list yet)`,
      onSelect: () => (addMode === "now" ? startAdding(typed) : choose({ id: null, name: typed })),
    });
  }

  return (
    <div>
      <Combobox
        id={id}
        value={text}
        onValueChange={(next) => {
          setText(next);
          setAdding(null);
          // Typing over a chosen university means choosing again.
          if (value) {
            setShown("");
            onChange(null);
          }
        }}
        options={options}
        loading={loading}
        emptyText={current?.error ?? (typed ? "No university found." : "Type to search.")}
        placeholder={placeholder}
        invalid={invalid}
        describedBy={describedBy}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      {value && value.id === null && (
        <p className="mt-1 text-xs text-muted">
          {addMode === "later"
            ? "It isn't in the list yet: it will be added when your account is created."
            : "Typed earlier and not in the university list: search for it and choose it (or add it) to find its courses."}
        </p>
      )}
      {adding && (
        <div
          className="mt-2 space-y-3 rounded-2xl border border-border p-4"
          onKeyDown={(e) => {
            // Enter adds the university instead of sending the form around it.
            if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
              e.preventDefault();
              void add();
            }
          }}
        >
          <div>
            <p className="text-sm font-semibold">Add a university</p>
            <p className="mt-0.5 text-xs text-muted">
              Search first in Korean and English. A new university can be used at once; a moderator checks it later.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium">
              English name
              <input
                value={adding.name}
                onChange={(e) => setAdding({ ...adding, name: e.target.value, error: undefined })}
                maxLength={160}
                placeholder="e.g. Kyungsung University"
                className="field mt-1 font-normal"
              />
            </label>
            <label className="block text-xs font-medium">
              Korean name
              <input
                value={adding.nameKo}
                onChange={(e) => setAdding({ ...adding, nameKo: e.target.value, error: undefined })}
                maxLength={160}
                placeholder="e.g. 경성대학교"
                className="field mt-1 font-normal"
              />
            </label>
          </div>
          {adding.error && (
            <p role="alert" className="text-sm font-medium text-danger">
              {adding.error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void add()} disabled={adding.busy} className="btn-primary px-4 py-1.5">
              {adding.busy ? "Adding…" : "Add university"}
            </button>
            <button type="button" onClick={() => setAdding(null)} disabled={adding.busy} className="btn-secondary px-4 py-1.5">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
