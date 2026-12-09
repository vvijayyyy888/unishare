"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useAuth } from "./AuthProvider";
import ReportDialog from "./ReportDialog";

export interface CardMenuItem {
  label: string;
  onSelect: () => void;
  icon?: "edit" | "folder" | "public" | "private" | "delete" | "remove" | "report";
  danger?: boolean;
}

const ICONS: Record<NonNullable<CardMenuItem["icon"]>, React.ReactNode> = {
  edit: <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4" />,
  folder: <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />,
  public: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.3 3.5 5.2 3.5 8.5s-1.1 6.2-3.5 8.5c-2.4-2.3-3.5-5.2-3.5-8.5s1.1-6.2 3.5-8.5z" />
    </>
  ),
  private: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>
  ),
  delete: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />,
  remove: <path d="M6.5 3.5h11a1 1 0 0 1 1 1V21l-6.5-4.2L5.5 21V4.5a1 1 0 0 1 1-1zM9 9.5h6" />,
  report: <path d="M5 21V4m0 0h11l-1.5 3.5L16 11H5" />,
};

/**
 * The "⋯" menu in a material card's corner: the page's own options for that
 * material (e.g. Edit details, Add to folder, Delete on My uploads), then
 * Report… for other people's materials. Nothing is shown when there's nothing
 * to offer. Arrow keys move between items; Escape closes and returns focus.
 */
export default function CardMenu({
  material,
  items = [],
  allowReport = true,
}: {
  material: { id: string; title: string; uploaderId: string };
  items?: CardMenuItem[];
  /** Offer Report… (never for the material's own uploader). */
  allowReport?: boolean;
}) {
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

  const own = auth.status === "signedIn" && auth.user.id === material.uploaderId;
  const all: CardMenuItem[] = [
    ...items,
    ...(allowReport && !own ? [{ label: "Report…", icon: "report" as const, onSelect: () => setReporting(true) }] : []),
  ];
  if (!all.length) return null;

  function onMenuKeyDown(e: React.KeyboardEvent) {
    const entries = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = entries.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") entries[(i + 1) % entries.length]?.focus();
    else if (e.key === "ArrowUp") entries[(i - 1 + entries.length) % entries.length]?.focus();
    else if (e.key === "Home") entries[0]?.focus();
    else if (e.key === "End") entries[entries.length - 1]?.focus();
    else if (e.key === "Tab") setOpen(false);
    else return;
    if (e.key !== "Tab") e.preventDefault();
  }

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
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-subtle hover:text-foreground"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <div
          ref={menu}
          id={id}
          role="menu"
          aria-label={`Actions for ${material.title}`}
          onKeyDown={onMenuKeyDown}
          className="glass-float absolute right-0 top-9 z-20 w-56 rounded-2xl border border-border p-1.5"
        >
          {all.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className={`flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-sm focus:bg-subtle focus:outline-none ${
                item.danger ? "text-danger hover:bg-danger-soft focus:bg-danger-soft" : "hover:bg-subtle"
              }`}
            >
              {item.icon && (
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  {ICONS[item.icon]}
                </svg>
              )}
              {item.label}
            </button>
          ))}
        </div>
      )}
      {reporting && <ReportDialog materialId={material.id} materialTitle={material.title} onClose={() => setReporting(false)} />}
    </div>
  );
}
