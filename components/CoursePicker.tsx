"use client";

import { useEffect, useState } from "react";
import {
  addCourse,
  courseChoiceLabel,
  courseLabel,
  hasHangul,
  looksLikeCourseCode,
  NO_COURSE_LABEL,
  searchCourses,
  textKey,
  type CourseChoice,
  type CourseOption,
} from "@/lib/courses";
import { useMyCourses } from "@/lib/my-courses";
import { createClient } from "@/lib/supabase/client";
import Combobox, { type ComboOption } from "./Combobox";

/**
 * Choose a course at a university by code or name, in Korean or English
 * ("CS201", "data str", "자료구조"); "My courses" come first. "Not for a specific
 * course" is always offered, and a missing course can be added (after the
 * search, so duplicates are avoided).
 */
export default function CoursePicker({
  id,
  universityId,
  userId,
  value,
  onChange,
  invalid,
  describedBy,
  allowNone = true,
}: {
  id: string;
  universityId: string | null;
  userId: string | null;
  value: CourseChoice | null;
  onChange: (course: CourseChoice | null) => void;
  invalid?: boolean;
  describedBy?: string;
  /** Offer "Not for a specific course" (uploads); not when saving My courses. */
  allowNone?: boolean;
}) {
  const label = courseChoiceLabel(value);
  const [text, setText] = useState(label);
  const [shown, setShown] = useState(label);
  if (label !== shown) {
    setShown(label);
    setText(label);
  }
  const [focused, setFocused] = useState(false);
  const [results, setResults] = useState<{ key: string; list: CourseOption[]; error?: string } | null>(null);
  const [adding, setAdding] = useState<{ code: string; name: string; other: string; busy: boolean; error?: string } | null>(null);
  const saved = useMyCourses(userId);

  const query = value || !focused || !universityId ? null : text.trim();
  const searchKey = query === null ? null : `${universityId}|${query}`;
  useEffect(() => {
    if (searchKey === null || query === null || !universityId) return;
    let cancelled = false;
    const timer = setTimeout(
      () => {
        searchCourses(createClient(), universityId, query, 8)
          .then((list) => !cancelled && setResults({ key: searchKey, list }))
          .catch((err) => !cancelled && setResults({ key: searchKey, list: [], error: err instanceof Error ? err.message : "Search failed." }));
      },
      query ? 150 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchKey, query, universityId]);

  const current = results && results.key === searchKey ? results : null;
  const loading = searchKey !== null && !current;

  function choose(next: CourseChoice) {
    const nextLabel = courseChoiceLabel(next);
    setText(nextLabel);
    setShown(nextLabel);
    setAdding(null);
    onChange(next);
  }

  function startAdding(typed: string) {
    setAdding(looksLikeCourseCode(typed) ? { code: typed, name: "", other: "", busy: false } : { code: "", name: typed, other: "", busy: false });
  }

  async function add() {
    if (!adding || !universityId) return;
    const first = adding.name.trim();
    const other = adding.other.trim();
    if (!first) return setAdding({ ...adding, error: "Enter the course's name." });
    // English name first and the Korean one in brackets, whichever field each was typed in.
    const korean = hasHangul(first) ? first : other || undefined;
    const english = hasHangul(first) ? other || first : first;
    setAdding({ ...adding, busy: true, error: undefined });
    try {
      const course = await addCourse(createClient(), universityId, { code: adding.code, name: english, nameKo: korean });
      choose({ kind: "course", course });
    } catch (err) {
      setAdding({ ...adding, busy: false, error: err instanceof Error ? err.message : "Couldn't add the course." });
    }
  }

  const typed = text.trim();
  const mine = (saved.courses ?? []).filter((c) => c.universityId === universityId);
  const mineIds = new Set(mine.map((c) => c.id));
  const options: ComboOption[] = [];
  const courseOption = (c: CourseOption, detail?: string): ComboOption => ({
    key: c.id,
    label: courseLabel(c),
    detail,
    onSelect: () => choose({ kind: "course", course: c }),
  });
  const count = (c: CourseOption) => (c.materials ? `${c.materials} ${c.materials === 1 ? "material" : "materials"}` : undefined);
  if (universityId && query === "") {
    // Nothing typed: My courses at once (already loaded), then the courses with the most materials.
    options.push(...mine.map((c) => courseOption(c, "My course")));
    if (current) options.push(...current.list.filter((c) => !mineIds.has(c.id)).map((c) => courseOption(c, count(c))));
  } else if (current && universityId) {
    options.push(...current.list.map((c) => courseOption(c, mineIds.has(c.id) ? "My course" : count(c))));
    // Offer a new course only once the text isn't (the start of) a listed code or name.
    const typedKey = textKey(typed);
    const listed = current.list.some((c) => [c.code, c.name, c.nameKo].some((s) => !!s && textKey(s).startsWith(typedKey)));
    if (!current.error && !listed) {
      options.push({ key: "add", action: true, label: `Add “${typed}” as a new course…`, onSelect: () => startAdding(typed) });
    }
  }
  if (allowNone) options.push({ key: "none", action: true, label: NO_COURSE_LABEL, onSelect: () => choose({ kind: "none" }) });

  const firstIsKorean = !!adding && hasHangul(adding.name);

  return (
    <div>
      <Combobox
        id={id}
        value={text}
        onValueChange={(next) => {
          setText(next);
          setAdding(null);
          if (value) {
            setShown("");
            onChange(null);
          }
        }}
        options={options}
        loading={loading}
        emptyText={current?.error ?? (universityId ? undefined : "Choose the university first.")}
        placeholder={
          universityId
            ? "Search by code or name, e.g. CS201 or 자료구조"
            : allowNone
              ? "Choose the university first, or pick “Not for a specific course”"
              : "Choose the university first"
        }
        invalid={invalid}
        describedBy={describedBy}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      {current?.error && <p className="mt-1 text-xs text-danger">{current.error}</p>}
      {adding && (
        <div
          className="mt-2 space-y-3 rounded-2xl border border-border p-4"
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
              e.preventDefault();
              void add();
            }
          }}
        >
          <div>
            <p className="text-sm font-semibold">Add a course</p>
            <p className="mt-0.5 text-xs text-muted">Check the suggestions first, so the same course isn&apos;t added twice.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
            <label className="block text-xs font-medium">
              Code <span className="font-normal text-muted">(optional)</span>
              <input
                value={adding.code}
                onChange={(e) => setAdding({ ...adding, code: e.target.value, error: undefined })}
                maxLength={30}
                placeholder="CS201"
                className="field mt-1 font-normal"
              />
            </label>
            <label className="block text-xs font-medium">
              Course name
              <input
                value={adding.name}
                onChange={(e) => setAdding({ ...adding, name: e.target.value, error: undefined })}
                maxLength={160}
                placeholder="As on your timetable, e.g. Data Structures or 자료구조"
                className="field mt-1 font-normal"
              />
            </label>
          </div>
          <label className="block text-xs font-medium">
            {firstIsKorean ? "English name" : "Korean name"} <span className="font-normal text-muted">(optional)</span>
            <input
              value={adding.other}
              onChange={(e) => setAdding({ ...adding, other: e.target.value, error: undefined })}
              maxLength={160}
              placeholder={firstIsKorean ? "e.g. Data Structures" : "e.g. 자료구조"}
              className="field mt-1 font-normal"
            />
          </label>
          {adding.error && (
            <p role="alert" className="text-sm font-medium text-danger">
              {adding.error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void add()} disabled={adding.busy} className="btn-primary px-4 py-1.5">
              {adding.busy ? "Adding…" : "Add course"}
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
