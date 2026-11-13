import Link from "next/link";
import type { ReactNode } from "react";
import { formatDate, formatSize } from "@/lib/format";
import type { Material } from "@/lib/types";
import { MaterialTypeBadge, RoleBadge, SectorBadge } from "./Badges";
import { VisibilityBadge } from "./Visibility";

export default function MaterialCard({
  material,
  actions,
  showVisibility = false,
}: {
  material: Material;
  actions?: ReactNode;
  /** Show the Public / Private badge (on the uploader's own list). */
  showVisibility?: boolean;
}) {
  return (
    <article className="panel group relative flex h-full flex-col p-4 transition hover:border-field-border focus-within:ring-2 focus-within:ring-foreground">
      <div className="flex flex-wrap gap-1.5">
        <MaterialTypeBadge type={material.materialType} />
        <SectorBadge sector={material.sector} />
        <RoleBadge role={material.role} />
        {showVisibility && <VisibilityBadge visibility={material.visibility} />}
      </div>
      <h3 className="mt-3 text-base font-semibold leading-snug">
        {/* Stretched link: the whole card is clickable, but only the title is announced */}
        <Link
          href={`/materials/${material.id}`}
          className="outline-none after:absolute after:inset-0 after:content-['']"
        >
          {material.title}
        </Link>
      </h3>
      {material.course && (
        <p className="mt-0.5 text-sm font-medium text-foreground">{material.course}</p>
      )}
      <p className="mt-2 line-clamp-3 flex-1 text-sm text-muted">{material.description}</p>
      <p className="mt-3 flex items-center justify-between text-xs text-muted">
        <time dateTime={material.uploadedAt}>{formatDate(material.uploadedAt)}</time>
        <span>
          {material.fileType.toUpperCase()} · {formatSize(material.sizeBytes)}
        </span>
      </p>
      {/* Above the stretched link, so these stay clickable. */}
      {actions && <div className="relative z-10 mt-4 flex flex-wrap gap-2 border-t border-border pt-3">{actions}</div>}
    </article>
  );
}
