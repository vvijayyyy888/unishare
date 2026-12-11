import { VIEW_LAYOUT, type ViewMode } from "@/lib/view-mode";

/** Placeholder cards while materials load: the shape of a card, one column on phones. */
export default function CardSkeletons({ count = 6, label = "Loading materials", view = "grid" }: { count?: number; label?: string; view?: ViewMode }) {
  // Compact cards and list rows: plain blocks of their height.
  if (view !== "grid") {
    return (
      <div role="status" aria-label={label} className={VIEW_LAYOUT[view]}>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} aria-hidden="true" className={`panel glass-card animate-pulse ${view === "list" ? "h-14" : "h-32"}`} />
        ))}
      </div>
    );
  }
  return (
    <div role="status" aria-label={label} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden="true" className="panel glass-card animate-pulse p-5">
          <div className="flex gap-2">
            <div className="h-6 w-16 rounded-full bg-subtle" />
            <div className="h-6 w-24 rounded-full bg-subtle" />
          </div>
          <div className="mt-4 h-5 w-4/5 rounded-md bg-subtle" />
          <div className="mt-2 h-4 w-3/5 rounded-md bg-subtle" />
          <div className="mt-4 h-3.5 w-full rounded-md bg-subtle" />
          <div className="mt-2 h-3.5 w-2/3 rounded-md bg-subtle" />
          <div className="mt-5 h-3 w-1/3 rounded-md bg-subtle" />
        </div>
      ))}
    </div>
  );
}
