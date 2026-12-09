import type { ReactNode } from "react";
import type { StudySummary } from "@/lib/ai";

type Table = StudySummary["keyInformation"]["tables"][number];

// ---------------------------------------------------------------------------
// Highlighting: key terms in bold (first time per block) and numbers with units
// in a soft pill, so values stand out when skimming.
// ---------------------------------------------------------------------------

const UNITS =
  "%|°C|°F|K|ns|µs|us|ms|s|min|h|Hz|kHz|MHz|GHz|bits?|bytes?|B|kB|KB|MB|GB|TB|nm|µm|mm|cm|km|m|mg|g|kg|mL|ml|L|mol|M|mV|kV|V|µA|mA|A|mW|kW|MW|W|kJ|J|kN|N|kPa|MPa|Pa|kΩ|MΩ|Ω|kOhm|MOhm|Ohm|ohms?|dB|rpm|fps";
const NUMBER = `(?<![\\p{L}\\p{N}.])[-−+]?\\d+(?:[.,]\\d+)*(?:\\s?(?:${UNITS}))?(?![\\p{L}\\p{N}])`;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function Highlight({ text, keywords, used }: { text: string; keywords: string[]; used?: Set<string> }) {
  const terms = keywords.filter((k) => !used?.has(k.toLowerCase())).sort((a, b) => b.length - a.length);
  // With no terms left, group 1 is (?!), which never matches, so numbers still do.
  const keywordPattern = terms.length ? `(?<![\\p{L}\\p{N}])(?:${terms.map(escapeRegex).join("|")})(?![\\p{L}\\p{N}])` : "(?!)";
  const pattern = new RegExp(`(${keywordPattern})|(${NUMBER})`, "giu");

  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    if (!m[0]) continue;
    const index = m.index ?? 0;
    if (index > last) out.push(text.slice(last, index));
    if (m[1] && !used?.has(m[1].toLowerCase())) {
      used?.add(m[1].toLowerCase());
      out.push(
        <strong key={index} className="font-semibold text-foreground">
          {m[1]}
        </strong>,
      );
    } else if (m[2]) {
      out.push(
        <mark key={index} className="whitespace-nowrap rounded-md bg-subtle px-1 py-px font-semibold tabular-nums text-foreground ring-1 ring-border">
          {m[2]}
        </mark>,
      );
    } else {
      out.push(m[0]);
    }
    last = index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------

export const SUMMARY_PARTS = [
  { id: "overview", label: "Overview" },
  { id: "topics", label: "Main topics" },
  { id: "key-info", label: "Key information" },
  { id: "results", label: "Results" },
  { id: "conclusion", label: "Conclusion" },
  { id: "remember", label: "Remember" },
  { id: "questions", label: "Exam questions" },
  { id: "revision", label: "Quick revision" },
] as const;

function Part({
  id,
  number,
  title,
  children,
}: {
  id: (typeof SUMMARY_PARTS)[number]["id"];
  number?: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={`summary-${id}`} aria-labelledby={`summary-${id}-title`} className="scroll-mt-24 border-t border-border pt-8">
      <h5 id={`summary-${id}-title`} className="flex items-baseline gap-3 text-xl font-semibold tracking-tight">
        {number !== undefined && (
          <span className="grid h-7 w-7 shrink-0 translate-y-[-1px] place-items-center rounded-full bg-primary text-sm text-on-primary">
            {number}
          </span>
        )}
        {title}
      </h5>
      <div className="mt-4 space-y-5">{children}</div>
    </section>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <h6 className="text-xs font-semibold uppercase tracking-wider text-muted">{children}</h6>;
}

function Bullets({ items, keywords, used }: { items: string[]; keywords: string[]; used?: Set<string> }) {
  return (
    <ul className="space-y-2">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3 leading-relaxed">
          <span aria-hidden="true" className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-foreground/60" />
          <span>
            <Highlight text={item} keywords={keywords} used={used} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function DataTable({ columns, rows, caption, keywords }: { columns: string[]; rows: string[][]; caption?: string; keywords: string[] }) {
  return (
    <figure className="space-y-2">
      {caption && <figcaption className="text-sm font-medium text-muted">{caption}</figcaption>}
      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full min-w-[28rem] border-collapse text-left text-sm">
          <thead className="bg-subtle">
            <tr>
              {columns.map((c, i) => (
                <th key={i} scope="col" className="px-4 py-2.5 font-semibold">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className="border-t border-border align-top">
                {row.map((value, c) =>
                  c === 0 ? (
                    <th key={c} scope="row" className="px-4 py-2.5 font-medium">
                      {value}
                    </th>
                  ) : (
                    <td key={c} className="px-4 py-2.5 leading-relaxed">
                      <Highlight text={value} keywords={keywords} />
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

const tableProps = (t: Table) => ({ columns: t.columns, rows: t.rows, caption: t.caption || undefined });

const QUESTION_KIND: Record<StudySummary["professorQuestions"][number]["kind"], string> = {
  concept: "Concept",
  implementation: "Implementation",
  calculation: "Calculation",
  result: "Results",
  conclusion: "Conclusion",
};

// ---------------------------------------------------------------------------
// The summary
// ---------------------------------------------------------------------------

export default function StudySummaryView({ summary: s }: { summary: StudySummary }) {
  const kw = s.keywords;
  const k = s.keyInformation;
  const hasKeyInfo = k.facts.length || k.terms.length || k.formulas.length || k.numbers.length || k.tables.length;
  const hasResults = s.results.items.length || s.results.comparisons.length || s.results.notes;

  return (
    <div className="space-y-8 text-[0.95rem] leading-relaxed">
      <Part id="overview" number={1} title="Overview">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl bg-subtle p-5">
            <Label>What it&apos;s about</Label>
            <p className="mt-2">
              <Highlight text={s.overview.topic} keywords={kw} used={new Set()} />
            </p>
          </div>
          <div className="rounded-2xl bg-subtle p-5">
            <Label>Purpose</Label>
            <p className="mt-2">
              <Highlight text={s.overview.purpose} keywords={kw} used={new Set()} />
            </p>
          </div>
        </div>
      </Part>

      <Part id="topics" number={2} title="Main topics">
        <ol className="space-y-4">
          {s.sections.map((section, i) => {
            const used = new Set<string>();
            return (
              <li key={i} className="rounded-2xl border border-border p-5">
                <h6 className="font-semibold">
                  <span className="mr-2 text-muted tabular-nums">2.{i + 1}</span>
                  {section.heading}
                </h6>
                <p className="mt-2">
                  <Highlight text={section.explanation} keywords={kw} used={used} />
                </p>
                {section.keyPoints.length > 0 && (
                  <div className="mt-3">
                    <Bullets items={section.keyPoints} keywords={kw} used={used} />
                  </div>
                )}
                {section.definitions.length > 0 && (
                  <dl className="mt-4 space-y-2 border-l-2 border-foreground/20 pl-4 text-sm">
                    {section.definitions.map((d, j) => (
                      <div key={j}>
                        <dt className="inline font-semibold">{d.term}: </dt>
                        <dd className="inline">
                          <Highlight text={d.definition} keywords={[]} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            );
          })}
        </ol>
      </Part>

      <Part id="key-info" number={3} title="Key information">
        {!hasKeyInfo && <p className="text-muted">No separate facts, formulas or figures stand out in this document.</p>}
        {k.facts.length > 0 && (
          <div className="space-y-3">
            <Label>Important facts</Label>
            <Bullets items={k.facts} keywords={kw} used={new Set()} />
          </div>
        )}
        {k.formulas.length > 0 && (
          <div className="space-y-3">
            <Label>Formulas</Label>
            <div className="grid gap-3 md:grid-cols-2">
              {k.formulas.map((f, i) => (
                <div key={i} className="rounded-2xl border border-border p-4">
                  <p className="text-sm font-semibold">{f.name}</p>
                  <p className="mt-2 overflow-x-auto rounded-xl bg-subtle px-3 py-2 font-mono text-[0.95em]">{f.expression}</p>
                  {f.meaning && <p className="mt-2 text-sm text-muted">{f.meaning}</p>}
                </div>
              ))}
            </div>
          </div>
        )}
        {k.numbers.length > 0 && (
          <div className="space-y-3">
            <Label>Numbers and results</Label>
            <DataTable columns={["What", "Value", "Context"]} rows={k.numbers.map((n) => [n.label, n.value, n.context])} keywords={[]} />
          </div>
        )}
        {k.terms.length > 0 && (
          <div className="space-y-3">
            <Label>Technical terms</Label>
            <DataTable columns={["Term", "Meaning"]} rows={k.terms.map((t) => [t.term, t.definition])} keywords={[]} />
          </div>
        )}
        {k.tables.map((t, i) => (
          <DataTable key={i} {...tableProps(t)} keywords={[]} />
        ))}
      </Part>

      <Part id="results" number={4} title="Important results and analysis">
        {!hasResults ? (
          <p className="text-muted">This document doesn&apos;t report experiments, calculations or practical results.</p>
        ) : (
          <>
            {s.results.items.length > 0 && (
              <ul className="space-y-3">
                {s.results.items.map((r, i) => (
                  <li key={i} className="rounded-2xl border border-border p-4">
                    <p className="font-medium">
                      <Highlight text={r.finding} keywords={kw} />
                    </p>
                    {r.meaning && (
                      <p className="mt-1.5 text-sm">
                        <span className="font-semibold">What it means: </span>
                        <Highlight text={r.meaning} keywords={[]} />
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {s.results.comparisons.map((t, i) => (
              <DataTable key={i} {...tableProps(t)} keywords={[]} />
            ))}
            {s.results.notes && (
              <p className="text-sm text-muted">
                <Highlight text={s.results.notes} keywords={[]} />
              </p>
            )}
          </>
        )}
      </Part>

      <Part id="conclusion" number={5} title="Conclusion">
        <Bullets items={s.conclusion.findings} keywords={kw} used={new Set()} />
        <div className="rounded-2xl bg-primary p-5 text-on-primary dark:border dark:border-border dark:bg-card">
          <p className="text-xs font-semibold uppercase tracking-wider opacity-70">What you should learn</p>
          <p className="mt-2 font-medium">{s.conclusion.lesson}</p>
        </div>
      </Part>

      <div className="rounded-3xl border border-border bg-solid p-5 sm:p-7">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Exam preparation</p>
        <div className="mt-2 space-y-8 [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0">
          <Part id="remember" title="Important things to remember">
            <ol className="grid gap-2 sm:grid-cols-2">
              {s.remember.map((item, i) => (
                <li key={i} className="flex gap-3 rounded-2xl bg-subtle px-4 py-3">
                  <span aria-hidden="true" className="font-semibold tabular-nums text-muted">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span>
                    <Highlight text={item} keywords={kw} used={new Set()} />
                  </span>
                </li>
              ))}
            </ol>
          </Part>

          <Part id="questions" title="Professor's possible questions">
            <p className="-mt-2 text-sm text-muted">Try answering each one before you open it.</p>
            <div className="space-y-2">
              {s.professorQuestions.map((q, i) => (
                <details key={i} className="group rounded-2xl border border-border bg-card open:bg-subtle">
                  <summary className="flex cursor-pointer list-none items-start gap-3 rounded-2xl p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
                    <span className="font-semibold tabular-nums text-muted">Q{i + 1}</span>
                    <span className="flex-1 font-medium">{q.question}</span>
                    <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-xs text-muted">{QUESTION_KIND[q.kind]}</span>
                    <span aria-hidden="true" className="shrink-0 text-muted transition-transform group-open:rotate-180">
                      ▾
                    </span>
                  </summary>
                  <div className="px-4 pb-4 pl-12">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted">Answer</p>
                    <p className="mt-1">
                      <Highlight text={q.answer} keywords={kw} />
                    </p>
                  </div>
                </details>
              ))}
            </div>
          </Part>

          <Part id="revision" title="Quick revision">
            <p className="-mt-2 text-sm text-muted">The whole document in about a minute.</p>
            <ol className="space-y-2">
              {s.quickRevision.map((line, i) => (
                <li key={i} className="flex gap-3">
                  <span aria-hidden="true" className="w-5 shrink-0 text-right font-semibold tabular-nums text-muted">
                    {i + 1}.
                  </span>
                  <span>
                    <Highlight text={line} keywords={kw} used={new Set()} />
                  </span>
                </li>
              ))}
            </ol>
          </Part>
        </div>
      </div>

      {s.gaps.length > 0 && (
        <aside aria-labelledby="summary-gaps" className="rounded-2xl border-l-4 border-foreground/40 bg-subtle px-5 py-4">
          <h5 id="summary-gaps" className="font-semibold">
            Missing or unclear in the document
          </h5>
          <p className="mt-1 text-sm text-muted">The AI couldn&apos;t confirm these from the document, so check the original.</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
            {s.gaps.map((g, i) => (
              <li key={i}>{g}</li>
            ))}
          </ul>
        </aside>
      )}
    </div>
  );
}
