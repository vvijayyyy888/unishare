import { roleLabel } from "@/lib/format";
import { MODERATION_NOTICE, type ModerationStatus } from "@/lib/moderation";
import type { MaterialType, Sector, UploaderRole } from "@/lib/types";

// Monochrome: sectors are told apart by their label, not by colour.
const base = "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium";

export function SectorBadge({ sector }: { sector: Sector }) {
  return <span className={`${base} border border-border text-muted`}>{sector}</span>;
}

export function MaterialTypeBadge({ type }: { type: MaterialType }) {
  return (
    <span className={`${base} border border-field-border text-foreground`}>
      <span className="sr-only">Material type: </span>
      {type}
    </span>
  );
}

/** "Hidden" or "Removed" (moderation). Nothing for active materials unless `showActive`. */
export function ModerationBadge({ status, showActive = false }: { status: ModerationStatus; showActive?: boolean }) {
  if (status === "active") return showActive ? <span className={`${base} border border-success-border text-success`}>Active</span> : null;
  return <span className={`${base} bg-danger-soft text-danger ring-1 ring-danger-border`}>{MODERATION_NOTICE[status].badge}</span>;
}

export function RoleBadge({ role }: { role: UploaderRole }) {
  const style = role === "professor" ? "bg-primary text-on-primary" : "bg-secondary text-on-secondary";
  return (
    <span className={`${base} ${style}`}>{roleLabel[role]}</span>
  );
}
