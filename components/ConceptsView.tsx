import type { Concept } from "@/lib/types";

export default function ConceptsView({ concepts }: { concepts: Concept[] }) {
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {concepts.map((c, i) => (
        <li key={i} className="rounded-xl border border-border border-l-4 border-l-foreground bg-card p-4">
          <h4 className="font-bold">{c.term}</h4>
          <dl className="mt-2 space-y-2 text-sm">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Definition</dt>
              <dd className="mt-0.5">{c.definition}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-foreground">Why it matters</dt>
              <dd className="mt-0.5">{c.whyItMatters}</dd>
            </div>
          </dl>
        </li>
      ))}
    </ul>
  );
}
