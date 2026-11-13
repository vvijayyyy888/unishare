"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { notifyMaterialsChanged, useMaterialsVersion } from "@/lib/material-events";
import { clearNewUploads, peekNewUploads, subscribeNewUploads } from "@/lib/new-uploads";
import { countMaterialsByUploader, deleteMaterial } from "@/lib/materials";
import { createClient } from "@/lib/supabase/client";
import type { Material } from "@/lib/types";
import { useAuth } from "./AuthProvider";
import BrowseMaterials from "./BrowseMaterials";
import ConfirmDialog from "./ConfirmDialog";
import { VisibilityToggle } from "./Visibility";

/**
 * The signed-in user's own materials (public and private), with the same
 * search and filters as Browse. Right after an upload that made several
 * materials, the new ones are marked "New" and the first is scrolled into view
 * (only then: a reload or a later visit shows the plain list).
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
  const [deleting, setDeleting] = useState<Material | null>(null);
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

  return (
    <>
      <section className="flex flex-wrap items-end justify-between gap-4 pb-8 pt-2 sm:pb-10">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">My uploads</h1>
          <p className="mt-3 text-muted sm:text-lg" aria-live="polite">
            {total === null ? <span className="inline-block h-5 w-24 animate-pulse rounded bg-subtle align-middle" /> : `${total} ${total === 1 ? "upload" : "uploads"}`}
          </p>
        </div>
        <Link href="/upload" className="btn-primary px-5 py-2.5">
          + Upload new
        </Link>
      </section>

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
        renderActions={(m) => (
          <>
            <Link href={`/materials/${m.id}?from=mine`} className="btn-secondary px-4 py-1.5 text-sm">
              Open
            </Link>
            <VisibilityToggle material={m} />
            <button
              type="button"
              onClick={() => setDeleting(m)}
              aria-label={`Delete ${m.title}`}
              className="rounded-full border border-danger-border px-4 py-1.5 text-sm font-medium text-danger hover:bg-danger-soft"
            >
              Delete
            </button>
          </>
        )}
      />

      {deleting && (
        <ConfirmDialog
          title="Delete this material?"
          confirmLabel="Delete"
          busyLabel="Deleting…"
          tone="danger"
          onConfirm={async () => {
            await deleteMaterial(createClient(), deleting);
            notifyMaterialsChanged();
          }}
          onClose={() => setDeleting(null)}
        >
          <p>
            <span className="font-medium text-foreground">“{deleting.title}”</span> and its files will be removed for everyone,
            along with its saved summaries and quizzes. This can&apos;t be undone.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
