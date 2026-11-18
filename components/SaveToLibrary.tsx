"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  createFolder,
  folderPath,
  folderTree,
  removeFromLibrary,
  saveToLibrary,
  savedItem,
  useLibrary,
} from "@/lib/library";
import { useAuth } from "./AuthProvider";

interface MaterialRef {
  id: string;
  title: string;
}

function BookmarkIcon({ filled, className = "h-4 w-4" }: { filled: boolean; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M6.5 3.5h11a1 1 0 0 1 1 1V21l-6.5-4.2L5.5 21V4.5a1 1 0 0 1 1-1z" />
    </svg>
  );
}

/**
 * Save a material to the Library (or move it to another folder, or remove it).
 * Shows as a bookmark icon (cards) or a labelled button (material page, My
 * uploads); filled once saved. Signed-out visitors are sent to log in.
 */
export function SaveButton({
  material,
  variant = "icon",
  ownUpload = false,
  className,
}: {
  material: MaterialRef;
  variant?: "icon" | "label";
  /** On My uploads: the wording is about folders, not saving. */
  ownUpload?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const { auth } = useAuth();
  const userId = auth.status === "signedIn" ? auth.user.id : null;
  const library = useLibrary(userId);
  const item = savedItem(library, material.id);
  const path = item ? folderPath(library.folders, item.folderId) : "";
  const [open, setOpen] = useState(false);

  const signedOut = auth.status === "signedOut";
  const onClick = () => {
    if (signedOut) router.push(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    else setOpen(true);
  };
  const label = item ? (path ? `In ${path}` : "Saved") : ownUpload ? "Add to folder" : "Save";
  const description = signedOut
    ? "Log in to save this to your Library"
    : item
      ? `Saved${path ? ` in ${path}` : ""}: change folder or remove`
      : `Save “${material.title}” to your Library`;

  return (
    <>
      {variant === "icon" ? (
        <button
          type="button"
          onClick={onClick}
          aria-label={description}
          aria-haspopup="dialog"
          title={description}
          className={className ?? `grid h-8 w-8 place-items-center rounded-full hover:bg-subtle ${item ? "text-foreground" : "text-muted hover:text-foreground"}`}
        >
          <BookmarkIcon filled={!!item} />
        </button>
      ) : (
        <button
          type="button"
          onClick={onClick}
          aria-haspopup="dialog"
          title={description}
          className={className ?? "inline-flex max-w-full items-center gap-1.5 rounded-full border border-border px-4 py-1.5 text-sm font-medium hover:bg-subtle"}
        >
          <BookmarkIcon filled={!!item} />
          <span className="truncate">{label}</span>
        </button>
      )}
      {open && <SaveToLibraryDialog materials={[material]} ownUpload={ownUpload} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * Choose a folder (or none) for one or several materials, create a folder on
 * the way, or (one saved material) remove it from the Library.
 */
export function SaveToLibraryDialog({
  materials,
  ownUpload = false,
  onClose,
  onSaved,
}: {
  materials: MaterialRef[];
  ownUpload?: boolean;
  onClose: () => void;
  /** After saving or moving (e.g. to leave selection mode). */
  onSaved?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const { auth } = useAuth();
  const userId = auth.status === "signedIn" ? auth.user.id : null;
  const library = useLibrary(userId);
  const single = materials.length === 1 ? materials[0] : null;
  const existing = single ? savedItem(library, single.id) : undefined;
  const allSaved = materials.every((m) => savedItem(library, m.id));
  const [picked, setPicked] = useState<string | null>(null);
  const choice = picked ?? existing?.folderId ?? "none";
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  async function addFolder() {
    if (!newName.trim()) return;
    setBusy(true);
    setError(null);
    const { folder, error } = await createFolder(newName, null);
    setBusy(false);
    if (error || !folder) return setError(error ?? "Couldn't create the folder.");
    setNewName("");
    setPicked(folder.id);
  }

  async function save() {
    setBusy(true);
    setError(null);
    for (const m of materials) {
      const problem = await saveToLibrary(m.id, choice === "none" ? null : choice);
      if (problem) {
        setBusy(false);
        return setError(problem);
      }
    }
    setBusy(false);
    onSaved?.();
    onClose();
  }

  async function remove() {
    if (!single) return;
    setBusy(true);
    setError(null);
    const problem = await removeFromLibrary(single.id);
    setBusy(false);
    if (problem) return setError(problem);
    onClose();
  }

  const n = materials.length;
  const title = single
    ? existing
      ? "Saved in your Library"
      : ownUpload
        ? "Add to a folder"
        : "Save to Library"
    : allSaved
      ? `Move ${n} materials`
      : `Add ${n} materials to a folder`;
  const tree = folderTree(library.folders);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      onCancel={(e) => (busy ? e.preventDefault() : onClose())}
      onClick={(e) => e.target === e.currentTarget && !busy && onClose()}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-3xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50"
    >
      <div className="space-y-4 p-6">
        <div>
          <h2 id={`${id}-title`} className="text-lg font-semibold">
            {title}
          </h2>
          <p className="mt-1 truncate text-sm text-muted" title={single?.title}>
            {single ? `“${single.title}”` : `${n} selected materials`}
          </p>
        </div>

        {library.status === "missing" || library.status === "error" ? (
          <p role="alert" className="rounded-xl border-l-4 border-danger-border bg-danger-soft px-3 py-2 text-sm">
            {library.error}
          </p>
        ) : library.status !== "ready" ? (
          <p className="text-sm text-muted">Loading your folders…</p>
        ) : (
          <>
            <fieldset className="space-y-1">
              <legend className="mb-1.5 text-sm font-medium">Folder</legend>
              <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
                <FolderChoice name={`${id}-folder`} value="none" checked={choice === "none"} onPick={setPicked} label="No folder" hint="Saved, in “Not in a folder”" />
                {tree.map(({ folder, depth }) => (
                  <FolderChoice
                    key={folder.id}
                    name={`${id}-folder`}
                    value={folder.id}
                    checked={choice === folder.id}
                    onPick={setPicked}
                    label={folder.name}
                    depth={depth}
                  />
                ))}
              </div>
            </fieldset>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void addFolder();
              }}
              className="flex gap-2"
            >
              <label htmlFor={`${id}-new`} className="sr-only">
                New folder name
              </label>
              <input
                id={`${id}-new`}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={80}
                placeholder="New folder, e.g. Exam prep"
                className="field min-w-0 flex-1"
              />
              <button type="submit" disabled={busy || !newName.trim()} className="btn-secondary px-4">
                Add
              </button>
            </form>
          </>
        )}

        {error && (
          <p role="alert" className="rounded-xl border-l-4 border-danger-border bg-danger-soft px-3 py-2 text-sm">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center">
          {existing && (
            <button
              type="button"
              onClick={remove}
              disabled={busy}
              className="rounded-full px-4 py-2 text-sm font-medium text-danger hover:bg-danger-soft sm:mr-auto"
            >
              Remove from Library
            </button>
          )}
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary sm:ml-auto">
            Cancel
          </button>
          <button type="button" onClick={save} disabled={busy || library.status !== "ready"} aria-busy={busy} className="btn-primary">
            {busy ? "Saving…" : !single ? "Save to folder" : existing ? "Move" : "Save"}
          </button>
        </div>
      </div>
    </dialog>
  );
}

function FolderChoice({
  name,
  value,
  checked,
  onPick,
  label,
  hint,
  depth = 0,
}: {
  name: string;
  value: string;
  checked: boolean;
  onPick: (value: string) => void;
  label: string;
  hint?: string;
  depth?: 0 | 1;
}) {
  return (
    <label
      className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm ${checked ? "border-foreground bg-subtle" : "border-transparent hover:bg-subtle"} ${depth ? "ml-6" : ""}`}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={() => onPick(value)} className="accent-[var(--color-primary)]" />
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
        {value === "none" ? <path d="M6.5 3.5h11a1 1 0 0 1 1 1V21l-6.5-4.2L5.5 21V4.5a1 1 0 0 1 1-1z" /> : <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />}
      </svg>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {hint && <span className="hidden text-xs text-muted sm:inline">{hint}</span>}
    </label>
  );
}
