"use client";

import { useEffect, useId, useRef, useState } from "react";
import ReportDialog from "./ReportDialog";
import { useAuth } from "./AuthProvider";

/**
 * The "⋯" menu in a material card's corner. Its only item for now is Report;
 * it isn't shown on the uploader's own cards (they have their own actions).
 */
export default function CardMenu({ material }: { material: { id: string; title: string; uploaderId: string } }) {
  const { auth } = useAuth();
  const [open, setOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (auth.status === "signedIn" && auth.user.id === material.uploaderId) return null;

  return (
    // Above the card's stretched link, so the menu is clickable.
    <div className="relative z-10">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`More actions for ${material.title}`}
        onClick={() => setOpen((o) => !o)}
        className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-subtle hover:text-foreground"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <div ref={menu} id={id} role="menu" aria-label="Material actions" className="panel absolute right-0 top-9 z-20 w-44 rounded-2xl p-1.5 shadow-lg">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setReporting(true);
            }}
            className="flex w-full items-center gap-2 rounded-full px-3 py-2 text-left text-sm hover:bg-subtle"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 21V4m0 0h11l-1.5 3.5L16 11H5" />
            </svg>
            Report…
          </button>
        </div>
      )}
      {reporting && <ReportDialog materialId={material.id} materialTitle={material.title} onClose={() => setReporting(false)} />}
    </div>
  );
}
