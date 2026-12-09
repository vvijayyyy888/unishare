"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { createFolder, deleteFolder, folderPath, folderTree, removeFromLibrary, renameFolder, useLibrary, type LibraryFolder } from "@/lib/library";
import { useMaterialsVersion } from "@/lib/material-events";
import { getLibraryMaterials } from "@/lib/materials";
import { createClient } from "@/lib/supabase/client";
import type { Material } from "@/lib/types";
import { useViewMode, VIEW_LAYOUT, type ViewMode } from "@/lib/view-mode";
import { useAuth } from "./AuthProvider";
import type { CardMenuItem } from "./CardMenu";
import ConfirmDialog from "./ConfirmDialog";
import EditMaterialDialog from "./EditMaterialDialog";
import { SelectionBar, ViewModeSwitch } from "./ListControls";
import MaterialCard, { SelectBox, type CardSelection } from "./MaterialCard";
import { SaveToLibraryDialog } from "./SaveToLibrary";

/** "all": everything saved; "none": saved but not in a folder; otherwise a folder id. */
type View = "all" | "none" | string;

/**
 * The personal Library: saved materials (anyone's, including your own uploads)
 * organised in folders with one level of subfolders. Only the owner can see it.
 * The open folder is in the address (?folder=…), so Back returns to it. Three
 * views (grid, compact, list). Each card's "⋯" menu has Move to folder, Edit
 * details (your own uploads) and Remove; "Select" does Move and Remove for several.
 */
export default function LibraryView() {
  const { auth } = useAuth();
  const userId = auth.status === "signedIn" ? auth.user.id : null;
  const library = useLibrary(userId);
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get("folder") ?? "all";
  const view: View = requested === "all" || requested === "none" || library.folders.some((f) => f.id === requested) ? requested : "all";
  const [query, setQuery] = useState("");
  const [naming, setNaming] = useState<null | { mode: "new" | "rename"; parentId: string | null; folder?: LibraryFolder }>(null);
  const [deleting, setDeleting] = useState<LibraryFolder | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [display, setDisplay] = useViewMode("library");
  const [selecting, setSelecting] = useState(false);
  /** Selected saved materials, by material id. */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<null | "move" | "remove">(null);
  /** One material from a card's "⋯" menu; otherwise the bulk actions use the selection. */
  const [targets, setTargets] = useState<string[] | null>(null);
  const [editing, setEditing] = useState<Material | null>(null);

  const open = (next: View) => {
    setQuery("");
    setSelected(new Set());
    router.replace(next === "all" ? "/library" : `/library?folder=${encodeURIComponent(next)}`, { scroll: false });
  };

  // The saved materials themselves (cards), loaded again when the set of saved materials changes.
  const version = useMaterialsVersion();
  const savedKey = library.items.map((i) => i.materialId).sort().join(",");
  const [loaded, setLoaded] = useState<{ key: string; materials: Map<string, Material | null> } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    if (library.status !== "ready") return;
    let cancelled = false;
    getLibraryMaterials(createClient())
      .then((materials) => {
        if (cancelled) return;
        setLoaded({ key: `${savedKey}#${version}`, materials });
        setLoadError(null);
      })
      .catch((err) => !cancelled && setLoadError(err instanceof Error ? err.message : "Couldn't load your saved materials."));
    return () => {
      cancelled = true;
    };
  }, [library.status, savedKey, version]);
  const materials = loaded?.materials ?? null;

  const tree = folderTree(library.folders);
  const current = library.folders.find((f) => f.id === view) ?? null;
  const count = (folderId: string | null) => library.items.filter((i) => i.folderId === folderId).length;
  const subfolders = current && !current.parentId ? library.folders.filter((f) => f.parentId === current.id) : [];

  const inView = library.items.filter((i) => (view === "all" ? true : view === "none" ? !i.folderId : i.folderId === view));
  const q = query.trim().toLowerCase();
  const shown = q ? inView.filter((i) => materials?.get(i.materialId)?.title.toLowerCase().includes(q)) : inView;

  const heading = view === "all" ? "All saved" : view === "none" ? "Not in a folder" : folderPath(library.folders, view);

  const toggle = (materialId: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(materialId)) next.delete(materialId);
      else next.add(materialId);
      return next;
    });
  const finish = () => {
    setSelecting(false);
    setSelected(new Set());
  };
  const n = selected.size;
  const plural = (k: number) => `${k} ${k === 1 ? "material" : "materials"}`;
  const titleOf = (materialId: string) => materials?.get(materialId)?.title ?? "A material that's no longer available";
  const bulkIds = targets ?? [...selected];
  const closeBulk = () => {
    setBulk(null);
    setTargets(null);
  };

  /** The "⋯" menu of one saved material (Report… is added for other people's). */
  const menuFor = (material: Material): CardMenuItem[] => [
    {
      label: "Move to folder…",
      icon: "folder",
      onSelect: () => {
        setTargets([material.id]);
        setBulk("move");
      },
    },
    ...(userId && material.uploaderId === userId
      ? [{ label: "Edit details", icon: "edit" as const, onSelect: () => setEditing(material) }]
      : []),
    {
      label: "Remove from Library",
      icon: "remove",
      danger: true,
      onSelect: async () => {
        const problem = await removeFromLibrary(material.id);
        setNotice(problem ?? `Removed “${material.title}” from your Library.`);
      },
    },
  ];

  if (library.status === "missing" || library.status === "error") {
    return (
      <Shell>
        <p role="alert" className="rounded-2xl border-l-4 border-danger-border bg-danger-soft px-4 py-3 text-sm">
          {library.error}
        </p>
      </Shell>
    );
  }

  return (
    <Shell
      action={
        <div className="flex flex-wrap items-center gap-2">
          <ViewModeSwitch value={display} onChange={setDisplay} />
          <button
            type="button"
            onClick={() => (selecting ? finish() : setSelecting(true))}
            aria-pressed={selecting}
            disabled={library.status !== "ready"}
            className="btn-secondary px-5 py-2.5"
          >
            {selecting ? "Done" : "Select"}
          </button>
          <button type="button" onClick={() => setNaming({ mode: "new", parentId: null })} disabled={library.status !== "ready"} className="btn-primary px-5 py-2.5">
            + New folder
          </button>
        </div>
      }
    >
      <p role="status" className="sr-only">
        {notice ?? ""}
      </p>
      <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        {/* Views and folders: a column on wide screens, a scrollable row of chips on phones. */}
        <nav aria-label="Library folders" className="lg:sticky lg:top-20 lg:self-start">
          <ul className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:pb-0">
            <ViewLink label="All saved" count={library.items.length} active={view === "all"} onClick={() => open("all")} icon="all" />
            <ViewLink label="Not in a folder" count={count(null)} active={view === "none"} onClick={() => open("none")} icon="none" />
            <li aria-hidden="true" className="hidden px-3 pb-1 pt-4 text-xs font-semibold uppercase tracking-wider text-muted lg:block">
              Folders
            </li>
            {tree.map(({ folder, depth }) => (
              <ViewLink key={folder.id} label={folder.name} count={count(folder.id)} active={view === folder.id} onClick={() => open(folder.id)} icon="folder" depth={depth} />
            ))}
            {library.status === "ready" && tree.length === 0 && (
              <li className="hidden px-3 py-2 text-sm text-muted lg:block">No folders yet. Create one to sort your materials.</li>
            )}
          </ul>
        </nav>

        <section aria-labelledby="library-heading" className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h2 id="library-heading" className="min-w-0 flex-1 truncate text-2xl font-semibold tracking-tight">
              {heading}
            </h2>
            {current && (
              <div className="flex flex-wrap gap-2">
                {!current.parentId && (
                  <button type="button" onClick={() => setNaming({ mode: "new", parentId: current.id })} className="btn-secondary px-4 py-1.5 text-sm">
                    + Subfolder
                  </button>
                )}
                <button type="button" onClick={() => setNaming({ mode: "rename", parentId: current.parentId, folder: current })} className="btn-secondary px-4 py-1.5 text-sm">
                  Rename
                </button>
                <button type="button" onClick={() => setDeleting(current)} className="rounded-full border border-danger-border px-4 py-1.5 text-sm font-medium text-danger hover:bg-danger-soft">
                  Delete
                </button>
              </div>
            )}
          </div>

          {inView.length > 3 && (
            <div>
              <label htmlFor="library-search" className="sr-only">
                Search in {heading}
              </label>
              <input
                id="library-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search in ${heading}…`}
                className="field rounded-full px-5"
              />
            </div>
          )}

          {subfolders.length > 0 && (
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" aria-label="Subfolders">
              {subfolders.map((f) => (
                <li key={f.id}>
                  <button type="button" onClick={() => open(f.id)} className="glass-card flex w-full items-center gap-3 rounded-2xl border border-border px-4 py-3 text-left hover:bg-subtle">
                    <FolderIcon />
                    <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
                    <span className="text-xs tabular-nums text-muted">{count(f.id)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {loadError && (
            <p role="alert" className="text-sm text-danger">
              {loadError}
            </p>
          )}

          {library.status !== "ready" || (!materials && inView.length > 0) ? (
            <div className={VIEW_LAYOUT[display]} aria-busy="true" aria-label="Loading">
              {Array.from({ length: 3 }, (_, i) => (
                <div key={i} className={`panel glass-card animate-pulse ${display === "list" ? "h-14" : display === "compact" ? "h-32" : "h-44"}`} />
              ))}
            </div>
          ) : shown.length === 0 ? (
            <Empty view={view} searching={!!q} hasSubfolders={subfolders.length > 0} />
          ) : (
            <ul className={VIEW_LAYOUT[display]}>
              {shown.map((item) => (
                <li key={item.id}>
                  <SavedCard
                    materialId={item.materialId}
                    material={materials?.get(item.materialId)}
                    folderLabel={view === "all" && item.folderId ? folderPath(library.folders, item.folderId) : null}
                    view={display}
                    selection={selecting ? { selected: selected.has(item.materialId), onToggle: () => toggle(item.materialId) } : undefined}
                    menuFor={menuFor}
                    onRemoved={() => setNotice("Removed it from your Library.")}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {selecting && (
        <SelectionBar
          count={n}
          total={shown.length}
          onSelectAll={() => setSelected(new Set(shown.map((i) => i.materialId)))}
          onClear={() => setSelected(new Set())}
          onDone={finish}
        >
          <button type="button" onClick={() => setBulk("move")} disabled={!n} className="rounded-full border border-border px-3.5 py-1.5 text-sm font-medium hover:bg-subtle disabled:opacity-40">
            Move to folder
          </button>
          <button
            type="button"
            onClick={() => setBulk("remove")}
            disabled={!n}
            className="rounded-full border border-danger-border px-3.5 py-1.5 text-sm font-medium text-danger hover:bg-danger-soft disabled:opacity-40"
          >
            Remove from Library
          </button>
        </SelectionBar>
      )}

      {bulk === "move" && (
        <SaveToLibraryDialog
          materials={bulkIds.map((id) => ({ id, title: titleOf(id) }))}
          onClose={closeBulk}
          onSaved={() => {
            setNotice(bulkIds.length === 1 ? `Moved “${titleOf(bulkIds[0])}”.` : `Moved ${plural(bulkIds.length)}.`);
            if (!targets) setSelected(new Set());
          }}
        />
      )}

      {editing && <EditMaterialDialog material={editing} onClose={() => setEditing(null)} />}

      {bulk === "remove" && (
        <ConfirmDialog
          title={bulkIds.length === 1 ? "Remove this material from your Library?" : `Remove ${bulkIds.length} materials from your Library?`}
          confirmLabel="Remove"
          busyLabel="Removing…"
          tone="danger"
          onConfirm={async () => {
            for (const id of bulkIds) {
              const problem = await removeFromLibrary(id);
              if (problem) throw new Error(problem);
            }
            setNotice(`Removed ${plural(bulkIds.length)} from your Library.`);
            if (!targets) setSelected(new Set());
          }}
          onClose={closeBulk}
        >
          <p>They&apos;re only taken out of your Library: the materials themselves aren&apos;t deleted, and you can save them again any time.</p>
        </ConfirmDialog>
      )}

      {naming && (
        <NameDialog
          title={naming.mode === "rename" ? "Rename folder" : naming.parentId ? "New subfolder" : "New folder"}
          initial={naming.folder?.name ?? ""}
          confirmLabel={naming.mode === "rename" ? "Rename" : "Create"}
          hint={naming.mode === "new" && naming.parentId ? `Inside “${library.folders.find((f) => f.id === naming.parentId)?.name ?? ""}”` : undefined}
          onSubmit={async (name) => {
            if (naming.mode === "rename" && naming.folder) return renameFolder(naming.folder.id, name);
            const { folder, error } = await createFolder(name, naming.parentId);
            if (folder) open(folder.id);
            return error ?? null;
          }}
          onClose={() => setNaming(null)}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete this folder?"
          confirmLabel="Delete folder"
          busyLabel="Deleting…"
          tone="danger"
          onConfirm={async () => {
            const problem = await deleteFolder(deleting.id);
            if (problem) throw new Error(problem);
            if (view === deleting.id || deleting.id === current?.parentId) open("all");
            setNotice(`Deleted the folder “${deleting.name}”.`);
          }}
          onClose={() => setDeleting(null)}
        >
          <p>
            <span className="font-medium text-foreground">“{deleting.name}”</span>
            {library.folders.some((f) => f.parentId === deleting.id) ? " and its subfolders" : ""} will be deleted. The materials in it stay in your
            Library, under <span className="font-medium text-foreground">Not in a folder</span>.
          </p>
        </ConfirmDialog>
      )}
    </Shell>
  );
}

function Shell({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <>
      <section className="flex flex-wrap items-end justify-between gap-4 pb-8 pt-2 sm:pb-10">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Library</h1>
          <p className="mt-3 max-w-2xl text-muted sm:text-lg">
            Materials you saved, including your own uploads, sorted into your folders. Only you can see your Library.
          </p>
        </div>
        {action}
      </section>
      {children}
    </>
  );
}

function ViewLink({
  label,
  count,
  active,
  onClick,
  icon,
  depth = 0,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
  icon: "all" | "none" | "folder";
  depth?: 0 | 1;
}) {
  return (
    <li className="shrink-0">
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? "true" : undefined}
        className={`flex w-full items-center gap-2.5 whitespace-nowrap rounded-full px-3.5 py-2 text-left text-sm font-medium transition-colors ${depth ? "lg:pl-9" : ""} ${
          active ? "bg-sidebar-active text-sidebar-active-foreground" : "border border-border text-muted hover:bg-subtle hover:text-foreground lg:border-transparent"
        }`}
      >
        {icon === "folder" ? (
          <FolderIcon />
        ) : (
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
            {icon === "all" ? <path d="M6.5 3.5h11a1 1 0 0 1 1 1V21l-6.5-4.2L5.5 21V4.5a1 1 0 0 1 1-1z" /> : <path d="M4 7h16M4 12h16M4 17h10" strokeLinecap="round" />}
          </svg>
        )}
        <span className="min-w-0 flex-1 truncate lg:max-w-none">{label}</span>
        <span className="text-xs tabular-nums opacity-70">{count}</span>
      </button>
    </li>
  );
}

function FolderIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
    </svg>
  );
}

/**
 * One saved material: its card (click to open, or to select), or a stub when
 * it's no longer available. Moving and removing happen in selection mode; the
 * stub keeps its own Remove button, as there's nothing else to do with it.
 */
function SavedCard({
  materialId,
  material,
  folderLabel,
  view,
  selection,
  menuFor,
  onRemoved,
}: {
  materialId: string;
  material: Material | null | undefined;
  folderLabel: string | null;
  view: ViewMode;
  selection?: CardSelection;
  menuFor: (material: Material) => CardMenuItem[];
  onRemoved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    const problem = await removeFromLibrary(materialId);
    setBusy(false);
    if (problem) setError(problem);
    else onRemoved();
  }

  if (material === undefined) {
    return <div className={`panel glass-card animate-pulse ${view === "list" ? "h-14" : view === "compact" ? "h-32" : "h-44"}`} aria-hidden="true" />;
  }

  if (material === null) {
    const list = view === "list";
    return (
      <div
        className={`panel glass-card relative border-dashed ${list ? "flex items-center gap-3 px-4 py-3" : "flex h-full flex-col gap-2 p-4"} ${
          selection?.selected ? "bg-subtle ring-2 ring-focus" : ""
        }`}
      >
        {selection && (
          <label className="cursor-pointer after:absolute after:inset-0 after:content-['']">
            <input type="checkbox" checked={selection.selected} onChange={selection.onToggle} className="sr-only" />
            <span className="sr-only">Select this unavailable material</span>
            <SelectBox checked={selection.selected} />
          </label>
        )}
        <div className={list ? "min-w-0 flex-1" : "flex-1"}>
          <p className="text-sm font-semibold">No longer available</p>
          <p className="text-xs text-muted">Its uploader made it private, or it was removed or deleted.</p>
        </div>
        {!selection && (
          <button type="button" onClick={remove} disabled={busy} className="btn-secondary relative z-10 self-start px-4 py-1.5 text-sm">
            {busy ? "Removing…" : "Remove"}
          </button>
        )}
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <MaterialCard
      material={material}
      from="library"
      showSave={false}
      view={view}
      selection={selection}
      note={folderLabel ? `In ${folderLabel}` : undefined}
      menuItems={menuFor(material)}
    />
  );
}

function Empty({ view, searching, hasSubfolders }: { view: View; searching: boolean; hasSubfolders: boolean }) {
  const text = searching
    ? "Nothing here matches your search."
    : view === "all"
      ? "Nothing saved yet. Use the bookmark on any material to save it here."
      : view === "none"
        ? "Everything you saved is in a folder."
        : hasSubfolders
          ? "No materials directly in this folder. Open a subfolder above."
          : "This folder is empty. Use “Move” on a saved material, or the bookmark on any material, to add it here.";
  return (
    <div className="rounded-3xl border border-dashed border-field-border px-6 py-14 text-center">
      <p className="text-sm text-muted">{text}</p>
      {view === "all" && !searching && (
        <Link href="/browse" className="btn-primary mt-4 inline-flex">
          Browse materials
        </Link>
      )}
    </div>
  );
}

/** A small dialog asking for a folder name (new folder, subfolder, rename). */
function NameDialog({
  title,
  initial,
  confirmLabel,
  hint,
  onSubmit,
  onClose,
}: {
  title: string;
  initial: string;
  confirmLabel: string;
  hint?: string;
  onSubmit: (name: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      onCancel={(e) => (busy ? e.preventDefault() : onClose())}
      onClick={(e) => e.target === e.currentTarget && !busy && onClose()}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-3xl border border-border glass-float p-0 text-foreground backdrop:bg-scrim"
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return setError("Give the folder a name.");
          setBusy(true);
          setError(null);
          const problem = await onSubmit(name);
          setBusy(false);
          if (problem) setError(problem);
          else onClose();
        }}
        className="space-y-4 p-6"
      >
        <div>
          <h2 id={`${id}-title`} className="text-lg font-semibold">
            {title}
          </h2>
          {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
        </div>
        <label className="block text-sm">
          <span className="font-medium">Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus className="field mt-1 w-full" placeholder="e.g. Semester 1" />
        </label>
        {error && (
          <p role="alert" className="rounded-xl border-l-4 border-danger-border bg-danger-soft px-3 py-2 text-sm">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={busy} aria-busy={busy} className="btn-primary">
            {busy ? "Saving…" : confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
