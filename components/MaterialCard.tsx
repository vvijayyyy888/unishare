import Link from "next/link";
import type { ReactNode } from "react";
import { termYearLabel } from "@/lib/courses";
import { formatDate, formatSize } from "@/lib/format";
import type { Material } from "@/lib/types";
import type { ViewMode } from "@/lib/view-mode";
import { MaterialTypeBadge, ModerationBadge, RoleBadge, SectorBadge } from "./Badges";
import CardMenu, { type CardMenuItem } from "./CardMenu";
import { SaveButton } from "./SaveToLibrary";
import { VisibilityBadge } from "./Visibility";

/** Selection mode: the card ticks a checkbox instead of opening the material. */
export interface CardSelection {
  selected: boolean;
  onToggle: () => void;
}

/**
 * A material in a list, in three sizes: "grid" (the full card), "compact"
 * (smaller, no description) and "list" (one slim row). The whole card is
 * clickable: it opens the material, or in selection mode ticks its checkbox.
 */
export default function MaterialCard({
  material,
  actions,
  showVisibility = false,
  isNew = false,
  from,
  showSave = true,
  view = "grid",
  selection,
  note,
  menuItems,
}: {
  material: Material;
  actions?: ReactNode;
  /** Show the Public / Private badge (on the uploader's own list). */
  showVisibility?: boolean;
  /** Just uploaded: a "New" badge and a highlight that fades out. */
  isNew?: boolean;
  /** The list it's shown in, so the material page's back arrow returns there. */
  from?: "mine" | "library";
  /** The bookmark (Save) in the corner (hidden on the personal lists). */
  showSave?: boolean;
  view?: ViewMode;
  selection?: CardSelection;
  /** A short extra line, e.g. which Library folder it's in. */
  note?: string;
  /** The page's options in the "⋯" menu (Report… is added for other people's materials). */
  menuItems?: CardMenuItem[];
}) {
  const selecting = !!selection;
  const selected = !!selection?.selected;

  // The stretched element covering the card: a link, or (selecting) a checkbox label.
  const title = selection ? (
    <label className="cursor-pointer outline-none after:absolute after:inset-0 after:content-['']">
      <input type="checkbox" checked={selected} onChange={selection.onToggle} className="sr-only" />
      {material.title}
    </label>
  ) : (
    <Link href={`/materials/${material.id}${from ? `?from=${from}` : ""}`} className="outline-none after:absolute after:inset-0 after:content-['']">
      {material.title}
    </Link>
  );

  const checkbox = selecting && <SelectBox checked={selected} />;

  // Save and "⋯" sit above the stretched link; hidden while selecting (the card toggles instead).
  const corner = !selecting && (
    <div className="relative z-10 -mr-1 -mt-1 flex shrink-0 items-center">
      {showSave && <SaveButton material={material} />}
      <CardMenu material={material} items={menuItems} />
    </div>
  );

  // Course · University · Spring 2026 · note (only the parts that are set).
  const when = termYearLabel(material.term, material.academicYear);
  const parts = [
    material.course && <span className="font-medium text-foreground">{material.course}</span>,
    material.university && <span>{material.university}</span>,
    when && <span>{when}</span>,
    note && <span className="italic">{note}</span>,
  ].filter(Boolean);
  const place = parts.length > 0 && (
    <>
      {parts.map((part, i) => (
        <span key={i}>
          {i > 0 && <span aria-hidden="true"> · </span>}
          {part}
        </span>
      ))}
    </>
  );

  const frame = `panel glass-card group relative transition hover:border-field-border focus-within:ring-2 focus-within:ring-focus ${
    selected ? "bg-subtle ring-2 ring-focus" : ""
  } ${isNew ? "new-highlight" : ""}`;

  if (view === "list") {
    return (
      <article className={`${frame} flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3`}>
        {checkbox}
        <span aria-hidden="true" className="hidden w-11 shrink-0 rounded-md bg-subtle py-1 text-center text-[0.65rem] font-bold uppercase text-muted sm:block">
          {material.fileType}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold">{title}</h3>
          {place && <p className="truncate text-xs text-muted">{place}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {showVisibility && <ModerationBadge status={material.moderationStatus} />}
          {isNew && <NewBadge />}
          <span className="hidden md:inline-flex">
            <MaterialTypeBadge type={material.materialType} />
          </span>
          {showVisibility && <VisibilityBadge visibility={material.visibility} />}
        </div>
        <span className="hidden w-28 shrink-0 text-right text-xs tabular-nums text-muted lg:block">
          <time dateTime={material.uploadedAt}>{formatDate(material.uploadedAt)}</time>
        </span>
        <span className="hidden w-16 shrink-0 text-right text-xs tabular-nums text-muted lg:block">{formatSize(material.sizeBytes)}</span>
        {corner}
        {actions && <div className="relative z-10 flex basis-full flex-wrap gap-2 pt-1 sm:basis-auto sm:pt-0">{actions}</div>}
      </article>
    );
  }

  const compact = view === "compact";
  return (
    <article className={`${frame} flex h-full flex-col ${compact ? "p-3" : "p-4"}`}>
      <div className="flex items-start gap-2">
        {checkbox}
        <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
          {showVisibility && <ModerationBadge status={material.moderationStatus} />}
          {isNew && <NewBadge />}
          <MaterialTypeBadge type={material.materialType} />
          {!compact && <SectorBadge sector={material.sector} />}
          {!compact && <RoleBadge role={material.role} />}
          {showVisibility && <VisibilityBadge visibility={material.visibility} />}
        </div>
        {corner}
      </div>
      <h3 className={`font-semibold leading-snug ${compact ? "mt-2 line-clamp-2 text-sm" : "mt-3 text-base"}`}>{title}</h3>
      {place && <p className={`mt-0.5 text-muted ${compact ? "truncate text-xs" : "text-sm"}`}>{place}</p>}
      {compact ? <div className="flex-1" /> : <p className="mt-2 line-clamp-3 flex-1 text-sm text-muted">{material.description}</p>}
      <p className={`flex items-center justify-between text-xs text-muted ${compact ? "mt-2" : "mt-3"}`}>
        <time dateTime={material.uploadedAt}>{formatDate(material.uploadedAt)}</time>
        <span>
          {material.fileType.toUpperCase()} · {formatSize(material.sizeBytes)}
        </span>
      </p>
      {/* Above the stretched link, so these stay clickable. */}
      {actions && <div className={`relative z-10 flex flex-wrap gap-2 border-t border-border ${compact ? "mt-2 pt-2" : "mt-4 pt-3"}`}>{actions}</div>}
    </article>
  );
}

/** The visible checkbox of a selectable card (the real checkbox is hidden; the card is its label). */
export function SelectBox({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border-2 transition-colors ${checked ? "border-primary bg-primary text-on-primary" : "border-field-border bg-card"}`}
    >
      {checked && (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      )}
    </span>
  );
}

function NewBadge() {
  return (
    <span className="inline-flex items-center rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success ring-1 ring-success-border">
      New
    </span>
  );
}
