import type { StudySummary } from "./ai/schemas";

type Table = StudySummary["keyInformation"]["tables"][number];

const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");

function table(columns: string[], rows: string[][], caption?: string): string {
  return [
    caption ? `*${caption}*\n` : "",
    `| ${columns.map(cell).join(" | ")} |`,
    `| ${columns.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`),
  ].join("\n");
}

const dataTable = (t: Table) => table(t.columns, t.rows, t.caption);
const bullets = (items: string[]) => items.map((i) => `- ${i}`).join("\n");

/** The whole study summary as Markdown, for Copy and Download. */
export function studySummaryToMarkdown(s: StudySummary, fileName?: string): string {
  const k = s.keyInformation;
  const out: string[] = [`# ${s.title}`];
  if (fileName) out.push(`*AI study summary of ${fileName}*`);

  out.push("## 1. Overview", `**Topic:** ${s.overview.topic}`, `**Purpose:** ${s.overview.purpose}`);

  out.push("## 2. Main Topics");
  for (const section of s.sections) {
    out.push(`### ${section.heading}`, section.explanation);
    if (section.keyPoints.length) out.push(bullets(section.keyPoints));
    if (section.definitions.length) out.push(section.definitions.map((d) => `- **${d.term}:** ${d.definition}`).join("\n"));
  }

  out.push("## 3. Key Information");
  if (k.facts.length) out.push("### Important facts", bullets(k.facts));
  if (k.terms.length) out.push("### Technical terms", table(["Term", "Meaning"], k.terms.map((t) => [t.term, t.definition])));
  if (k.formulas.length) {
    out.push("### Formulas", k.formulas.map((f) => `- **${f.name}:** \`${f.expression}\`${f.meaning ? ` (${f.meaning})` : ""}`).join("\n"));
  }
  if (k.numbers.length) {
    out.push("### Numbers and results", table(["What", "Value", "Context"], k.numbers.map((n) => [n.label, n.value, n.context])));
  }
  for (const t of k.tables) out.push(dataTable(t));

  out.push("## 4. Important Results and Analysis");
  if (s.results.items.length) out.push(s.results.items.map((r) => `- **${r.finding}**${r.meaning ? ` ${r.meaning}` : ""}`).join("\n"));
  for (const t of s.results.comparisons) out.push(dataTable(t));
  if (s.results.notes) out.push(s.results.notes);
  if (!s.results.items.length && !s.results.comparisons.length && !s.results.notes) {
    out.push("The document doesn't report experimental or calculated results.");
  }

  out.push("## 5. Conclusion", bullets(s.conclusion.findings), `**What to learn:** ${s.conclusion.lesson}`);

  out.push("## Important Things to Remember", bullets(s.remember));
  out.push(
    "## Professor's Possible Questions",
    s.professorQuestions.map((q, i) => `**Q${i + 1}. ${q.question}**\n${q.answer}`).join("\n\n"),
  );
  out.push("## Quick Revision", s.quickRevision.map((line, i) => `${i + 1}. ${line}`).join("\n"));
  if (s.gaps.length) out.push("## Missing or Unclear in the Document", bullets(s.gaps));

  return `${out.join("\n\n")}\n`;
}
