import Link from "next/link";
import { MaterialTypeBadge, ModerationBadge } from "@/components/Badges";
import { VisibilityBadge } from "@/components/Visibility";
import type { Material } from "@/lib/types";

/**
 * A small card on Home; all of it opens the material. `status` adds whether it is public or
 * private, and Hidden or Removed. No date: it would be written with the server's locale here.
 */
export default function HomeCard({ material, from, status = false }: { material: Material; from?: "mine" | "library"; status?: boolean }) {
  const place = [material.course, material.university].filter(Boolean).join(" · ");
  return (
    <article className="panel glass-card relative flex h-full flex-col gap-2 p-4 transition hover:border-field-border focus-within:ring-2 focus-within:ring-focus">
      <div className="flex flex-wrap gap-1.5">
        {status && <ModerationBadge status={material.moderationStatus} />}
        <MaterialTypeBadge type={material.materialType} />
        {status && <VisibilityBadge visibility={material.visibility} />}
      </div>
      <h3 className="line-clamp-2 text-sm font-semibold leading-snug [overflow-wrap:anywhere]">
        <Link href={`/materials/${material.id}${from ? `?from=${from}` : ""}`} className="outline-none after:absolute after:inset-0 after:content-['']">
          {material.title}
        </Link>
      </h3>
      {place && <p className="mt-auto truncate text-xs text-muted">{place}</p>}
    </article>
  );
}
