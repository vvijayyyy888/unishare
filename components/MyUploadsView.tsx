"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { savedItem, useLibrary } from "@/lib/library";
import { notifyMaterialsChanged, useMaterialsVersion } from "@/lib/material-events";
import { clearNewUploads, peekNewUploads, subscribeNewUploads } from "@/lib/new-uploads";
import { countMaterialsByUploader, deleteMaterial, setMaterialsVisibility } from "@/lib/materials";
import { MODERATION_NOTICE } from "@/lib/moderation";
import { createClient } from "@/lib/supabase/client";
import type { Material } from "@/lib/types";
import { useViewMode } from "@/lib/view-mode";
import AppealDialog from "./AppealDialog";
import { useAuth } from "./AuthProvider";
import BrowseMaterials from "./BrowseMaterials";
import ConfirmDialog from "./ConfirmDialog";
import EditMaterialDialog from "./EditMaterialDialog";
import { SelectionBar, ViewModeSwitch } from "./ListControls";
import { SaveToLibraryDialog } from "./SaveToLibrary";

/** An action waiting for its dialog, on the selection (action bar) or on one material ("⋯" menu). */
type PendingAction = { kind: "folder" | "public" | "edit" | "delete"; materials: Material[] };

/**
 * The signed-in user's own materials (public and private), with the same
 * search and filters as Browse, in three views (grid, compact, list). Cards
 * just open the material; each card's "⋯" menu has Edit details, Add to
 * folder, Make public / private and Delete for that one material, and "Select"
 * switches to selection mode, where a bar offers the same for several.
 * Right after an upload that made several materials, the new ones are marked
 * "New" and the first is scrolled into view (only then).
 */
export default function MyUploadsView() {
  const { auth } = useAuth();
  // Materials handed over by the upload that just finished (read once, on arrival).
  const [newIds, setNewIds] = useState<string[]>(() => peekNewUploads() ?? []);
  useEffect(() => {
    clearNewUploads();
    // An upload finishing while this page is already open (View on the toast).
    return subscribeNewUploads((ids) => {
      clearNewUploads();
      setNewIds(ids);
    });
  }, []);
  const version = useMaterialsVersion();
  const [count, setCount] = useState<{ userId: string; total: number } | null>(null);
  const userId = auth.status === "signedIn" ? auth.user.id : null;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    countMaterialsByUploader(createClient(), userId)
      .then((total) => !cancelled && setCount({ userId, total }))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId, version]);
  const total = count && count.userId === userId ? count.total : null;

  // ---- View and selection ----
  const [view, setView] = useViewMode("my-uploads");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Map<string, Material>>(new Map());
  const [listed, setListed] = useState<Material[]>([]);
  const [action, setAction] = useState<PendingAction | null>(null);
  const library = useLibrary(userId);
  const [appealing, setAppealing] = useState<Material | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const chosen = [...selected.values()];
  const n = chosen.length;
  const plural = (k: number) => `${k} ${k === 1 ? "material" : "materials"}`;

  const toggle = (m: Material) =>
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(m.id)) next.delete(m.id);
      else next.set(m.id, m);
      return next;
    });
  const finish = () => {
    setSelecting(false);
    setSelected(new Map());
  };
  // Keep the selected materials' details fresh (e.g. after Edit details).
  const onResults = (materials: Material[]) => {
    setListed(materials);
    setSelected((prev) => {
      if (!prev.size) return prev;
      const next = new Map(prev);
      for (const m of materials) if (next.has(m.id)) next.set(m.id, m);
      return next;
    });
  };
  const done = (text: string) => {
    setMessage({ tone: "ok", text });
    setSelected(new Map());
    notifyMaterialsChanged();
  };

  async function makePrivate(materials: Material[]) {
    setBusy(true);
    setMessage(null);
    try {
      await setMaterialsVisibility(createClient(), materials.map((m) => m.id), "private");
      done(materials.length === 1 ? `“${materials[0].title}” is now private.` : `${plural(materials.length)} made private.`);
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof Error ? err.message : "Couldn't change the visibility." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="flex flex-wrap items-end justify-between gap-4 pb-8 pt-2 sm:pb-10">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">My uploads</h1>
          <p className="mt-3 text-muted sm:text-lg" aria-live="polite">
            {total === null ? <span className="inline-block h-5 w-24 animate-pulse rounded bg-subtle align-middle" /> : `${total} ${total === 1 ? "upload" : "uploads"}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ViewModeSwitch value={view} onChange={setView} />
          <button
            type="button"
            onClick={() => (selecting ? finish() : (setSelecting(true), setMessage(null)))}
            aria-pressed={selecting}
            className="btn-secondary px-5 py-2.5"
          >
            {selecting ? "Done" : "Select"}
          </button>
          <Link href="/upload" className="btn-primary px-5 py-2.5">
            + Upload new
          </Link>
        </div>
      </section>

      {message && (
        <p
          role={message.tone === "error" ? "alert" : "status"}
          className={`mb-4 rounded-xl px-4 py-2.5 text-sm ${message.tone === "error" ? "border-l-4 border-danger-border bg-danger-soft" : "bg-subtle"}`}
        >
          {message.text}
        </p>
      )}

      <BrowseMaterials
        scope="mine"
        showRoleFilter={false}
        heading="Your materials"
        headingId="my-uploads"
        empty={{
          title: "You haven't uploaded anything yet",
          text: "Share your notes, slides or books, and they'll appear here.",
          actionHref: "/upload",
          actionLabel: "Upload a material",
        }}
        newIds={newIds}
        view={view}
        showSave={false}
        selection={selecting ? { selectedIds: new Set(selected.keys()), onToggle: toggle } : undefined}
        onResultsChange={onResults}
        menuItems={(m) => [
          { label: "Edit details", icon: "edit", onSelect: () => setAction({ kind: "edit", materials: [m] }) },
          {
            label: savedItem(library, m.id)?.folderId ? "Move to folder…" : "Add to folder…",
            icon: "folder",
            onSelect: () => setAction({ kind: "folder", materials: [m] }),
          },
          m.visibility === "public"
            ? { label: "Make private", icon: "private", onSelect: () => void makePrivate([m]) }
            : { label: "Make public…", icon: "public", onSelect: () => setAction({ kind: "public", materials: [m] }) },
          { label: "Delete…", icon: "delete", danger: true, onSelect: () => setAction({ kind: "delete", materials: [m] }) },
        ]}
        // Cards stay clean: only hidden or removed materials get their notice and an Appeal button.
        renderActions={(m) =>
          m.moderationStatus === "active" ? null : (
            <>
              {view === "grid" && (
                <div role="status" className="basis-full rounded-xl border-l-4 border-danger-border bg-danger-soft px-3 py-2 text-xs">
                  <p className="font-semibold">{MODERATION_NOTICE[m.moderationStatus].title}</p>
                  <p className="mt-0.5">{MODERATION_NOTICE[m.moderationStatus].text}</p>
                  {m.moderationReason && <p className="mt-0.5 text-muted">Reason: {m.moderationReason}</p>}
                </div>
              )}
              <button type="button" onClick={() => setAppealing(m)} className="btn-primary px-4 py-1.5 text-sm">
                Appeal
              </button>
            </>
          )
        }
      />

      {selecting && (
        <SelectionBar
          count={n}
          total={listed.length}
          onSelectAll={() => setSelected(new Map(listed.map((m) => [m.id, m])))}
          onClear={() => setSelected(new Map())}
          onDone={finish}
        >
          <BarButton disabled={!n} onClick={() => setAction({ kind: "folder", materials: chosen })}>
            Add to folder
          </BarButton>
          <BarButton disabled={!n || busy} onClick={() => setAction({ kind: "public", materials: chosen })}>
            Make public
          </BarButton>
          <BarButton disabled={!n || busy} onClick={() => void makePrivate(chosen)}>
            {busy ? "Saving…" : "Make private"}
          </BarButton>
          <BarButton disabled={n !== 1} onClick={() => setAction({ kind: "edit", materials: chosen })} title={n > 1 ? "Select one material to edit its details" : undefined}>
            Edit details
          </BarButton>
          <BarButton disabled={!n} onClick={() => setAction({ kind: "delete", materials: chosen })} danger>
            Delete
          </BarButton>
        </SelectionBar>
      )}

      {action && <ActionDialogs action={action} onClose={() => setAction(null)} onDone={done} />}

      {appealing && userId && <AppealDialog material={appealing} userId={userId} onClose={() => setAppealing(null)} />}
    </>
  );
}

/** The dialog for a pending action, on one material or several. */
function ActionDialogs({ action, onClose, onDone }: { action: PendingAction; onClose: () => void; onDone: (text: string) => void }) {
  const targets = action.materials;
  const k = targets.length;
  const one = k === 1;
  const what = one ? `“${targets[0].title}”` : `${k} materials`;

  switch (action.kind) {
    case "folder":
      return (
        <SaveToLibraryDialog
          materials={targets.map(({ id, title }) => ({ id, title }))}
          ownUpload
          onClose={onClose}
          onSaved={() => onDone(`${one ? what : `${k} materials`} added to your Library.`)}
        />
      );
    case "edit":
      return targets[0] ? <EditMaterialDialog material={targets[0]} onClose={onClose} /> : null;
    case "public":
      return (
        <ConfirmDialog
          title={one ? "Make this material public?" : `Make ${k} materials public?`}
          confirmLabel="Make public"
          busyLabel="Saving…"
          onConfirm={async () => {
            await setMaterialsVisibility(createClient(), targets.map((m) => m.id), "public");
            onDone(one ? `${what} is now public.` : `${what} made public.`);
          }}
          onClose={onClose}
        >
          <p>
            <span className="font-medium text-foreground">Everyone will be able to see {one ? "it" : "them"}.</span> {one ? "It" : "They"} will appear on Browse
            and in search, and anyone can open the files and use the AI study tools on {one ? "it" : "them"}.
          </p>
          <TitleList materials={targets} />
        </ConfirmDialog>
      );
    case "delete":
      return (
        <ConfirmDialog
          title={one ? "Delete this material?" : `Delete ${k} materials?`}
          confirmLabel={one ? "Delete" : `Delete ${k}`}
          busyLabel="Deleting…"
          tone="danger"
          onConfirm={async () => {
            const failed: string[] = [];
            for (const m of targets) {
              try {
                await deleteMaterial(createClient(), m);
              } catch {
                failed.push(m.title);
              }
            }
            if (failed.length) {
              notifyMaterialsChanged();
              throw new Error(`Couldn't delete: ${failed.join(", ")}. Please try again.`);
            }
            onDone(`${what} deleted.`);
          }}
          onClose={onClose}
        >
          <p>
            {one ? "It" : "They"} and {one ? "its" : "their"} files will be removed for everyone, along with saved summaries and quizzes.{" "}
            <span className="font-medium text-foreground">This can&apos;t be undone.</span>
          </p>
          <TitleList materials={targets} />
        </ConfirmDialog>
      );
  }
}

function BarButton({
  children,
  onClick,
  disabled,
  danger,
  title,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`rounded-full border px-3.5 py-1.5 text-sm font-medium disabled:opacity-40 ${
        danger ? "border-danger-border text-danger hover:bg-danger-soft" : "border-border hover:bg-subtle"
      }`}
    >
      {children}
    </button>
  );
}

/** The first few selected titles, for confirmation dialogs. */
function TitleList({ materials }: { materials: Material[] }) {
  const shown = materials.slice(0, 5);
  return (
    <ul className="mt-3 list-disc space-y-0.5 pl-5 text-sm">
      {shown.map((m) => (
        <li key={m.id} className="truncate">
          {m.title}
        </li>
      ))}
      {materials.length > shown.length && <li className="list-none text-muted">and {materials.length - shown.length} more</li>}
    </ul>
  );
}
