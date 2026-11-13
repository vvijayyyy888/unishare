import { roleLabel } from "@/lib/format";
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

export function RoleBadge({ role }: { role: UploaderRole }) {
  const style = role === "professor" ? "bg-primary text-on-primary" : "bg-secondary text-on-secondary";
  return (
    <span className={`${base} ${style}`}>{roleLabel[role]}</span>
  );
}
