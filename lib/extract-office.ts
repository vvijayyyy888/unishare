// Text extraction for Word (.docx) and PowerPoint (.pptx) files, keeping the
// structure the AI needs: headings as "## " lines, lists, tables as "a | b"
// rows, slide order, speaker notes and chart data. Plain string parsing, so it
// runs the same in the browser (upload) and in Node (tests). Libraries are
// imported on demand so they only download when someone uploads such a file.

export async function extractDocxText(data: ArrayBuffer): Promise<string> {
  const mammoth = (await import("mammoth")).default;
  const { value: html } = await mammoth.convertToHtml(
    // The browser build reads `arrayBuffer`, the Node build reads `buffer`.
    { arrayBuffer: data, buffer: data } as { arrayBuffer: ArrayBuffer },
    // Images can't be summarised as text; skip them instead of inlining base64.
    { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) },
  );
  return tidy(
    decodeHtml(html)
      .replace(/<img\b[^>]*>/gi, "")
      .replace(/<table\b[\s\S]*?<\/table>/gi, (table) => `\n\n${htmlTableRows(table)}\n\n`)
      .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level: string, inner: string) => `\n\n${"#".repeat(Math.max(2, Number(level)))} ${inner}\n\n`)
      .replace(/<li\b[^>]*>/gi, "\n- ")
      .replace(/<\/(?:ul|ol)>/gi, "\n\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n\n")
      .replace(/<[^>]+>/g, "")
      .replace(/\u0000lt;/g, "<")
      .replace(/\u0000gt;/g, ">"),
  );
}

/** An HTML table as "| a | b |" rows, each cell flattened to one line. */
function htmlTableRows(table: string) {
  return [...table.matchAll(/<tr\b[\s\S]*?<\/tr>/gi)]
    .map((row) => {
      const cells = [...row[0].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) =>
        c[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
      );
      return `| ${cells.join(" | ")} |`;
    })
    .join("\n");
}

/**
 * Decode entities before stripping tags, but keep escaped < and > as
 * placeholders so text like "a < b" isn't mistaken for a tag.
 */
function decodeHtml(html: string) {
  return decode(html.replace(/&lt;/g, "\u0000lt;").replace(/&gt;/g, "\u0000gt;"));
}

export async function extractPptxText(data: ArrayBuffer): Promise<string> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(data);
  const read = (path: string) => zip.file(path)?.async("string") ?? Promise.resolve(null);

  const slides = await slideOrder(zip, read);
  const parts: string[] = [];
  for (const [index, slidePath] of slides.entries()) {
    const xml = await read(slidePath);
    if (!xml) continue;
    const blocks = drawingText(xml);
    const title = blocks.find((b) => !b.startsWith("|"))?.split("\n")[0] ?? "";
    const lines = [`## Slide ${index + 1}${title ? `: ${title}` : ""}`, ...blocks.filter((b) => b !== title)];

    const rels = await read(slidePath.replace(/slides\/(slide\d+\.xml)$/, "slides/_rels/$1.rels"));
    for (const target of relTargets(rels)) {
      const path = resolvePath(slidePath, target);
      if (/\/charts\/chart\d+\.xml$/.test(path)) {
        const chart = chartText(await read(path));
        if (chart) lines.push(chart);
      } else if (/\/notesSlides\/notesSlide\d+\.xml$/.test(path)) {
        const notes = drawingText((await read(path)) ?? "").filter((b) => !/^\d+$/.test(b.trim()));
        if (notes.length) lines.push(`Speaker notes: ${notes.join(" ")}`);
      }
    }
    parts.push(lines.join("\n"));
  }
  return tidy(parts.join("\n\n"));
}

/** Slide files in presentation order (from presentation.xml), or by number as a fallback. */
async function slideOrder(zip: import("jszip"), read: (path: string) => Promise<string | null>): Promise<string[]> {
  const byNumber = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)![1]) - Number(b.match(/(\d+)\.xml$/)![1]));
  const [presentation, rels] = await Promise.all([read("ppt/presentation.xml"), read("ppt/_rels/presentation.xml.rels")]);
  if (!presentation || !rels) return byNumber;
  const targets = new Map([...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => [attr(m[0], "Id"), attr(m[0], "Target")]));
  const ordered = [...presentation.matchAll(/<p:sldId\b[^>]*>/g)]
    .map((m) => targets.get(attr(m[0], "r:id")))
    .filter((t): t is string => !!t)
    .map((t) => resolvePath("ppt/presentation.xml", t))
    .filter((p) => zip.file(p));
  return ordered.length ? ordered : byNumber;
}

/** Text of a slide or notes page, block by block, in document order. Tables become "a | b" rows. */
function drawingText(xml: string): string[] {
  const blocks: string[] = [];
  for (const m of xml.matchAll(/<a:tbl\b[\s\S]*?<\/a:tbl>|<a:p\b[\s\S]*?<\/a:p>/g)) {
    if (m[0].startsWith("<a:tbl")) {
      const rows = [...m[0].matchAll(/<a:tr\b[\s\S]*?<\/a:tr>/g)].map(
        (row) => `| ${[...row[0].matchAll(/<a:tc\b[\s\S]*?<\/a:tc>/g)].map((cell) => paragraphsOf(cell[0]).join(" ")).join(" | ")} |`,
      );
      if (rows.length) blocks.push(rows.join("\n"));
    } else {
      const text = runsOf(m[0]);
      if (text.trim()) blocks.push(text.trim());
    }
  }
  return blocks;
}

function paragraphsOf(xml: string) {
  return [...xml.matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)].map((p) => runsOf(p[0]).trim()).filter(Boolean);
}

function runsOf(paragraph: string) {
  return [...paragraph.matchAll(/<a:t>([\s\S]*?)<\/a:t>|<a:br\b[^>]*\/>/g)].map((r) => (r[1] === undefined ? "\n" : decode(r[1]))).join("");
}

/** A chart's data as a small table: one row per series, using the values cached in the file. */
function chartText(xml: string | null): string | null {
  if (!xml) return null;
  const title = paragraphsOf(xml.match(/<c:title\b[\s\S]*?<\/c:title>/)?.[0] ?? "").join(" ");
  const series = [...xml.matchAll(/<c:ser\b[\s\S]*?<\/c:ser>/g)].map((s) => {
    const name = values(s[0].match(/<c:tx\b[\s\S]*?<\/c:tx>/)?.[0])[0] ?? "Series";
    const categories = values(s[0].match(/<c:(?:cat|xVal)\b[\s\S]*?<\/c:(?:cat|xVal)>/)?.[0]);
    const vals = values(s[0].match(/<c:(?:val|yVal)\b[\s\S]*?<\/c:(?:val|yVal)>/)?.[0]);
    return { name, categories, vals };
  });
  if (!series.some((s) => s.vals.length)) return null;
  const categories = series.find((s) => s.categories.length)?.categories ?? series[0].vals.map((_, i) => String(i + 1));
  return [
    `Chart${title ? `: ${title}` : ""}`,
    `| Series | ${categories.join(" | ")} |`,
    ...series.map((s) => `| ${s.name} | ${s.vals.join(" | ")} |`),
  ].join("\n");
}

function values(xml: string | undefined) {
  return xml ? [...xml.matchAll(/<c:v>([\s\S]*?)<\/c:v>/g)].map((v) => decode(v[1]).trim()) : [];
}

function relTargets(rels: string | null) {
  return rels ? [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => attr(m[0], "Target")).filter((t): t is string => !!t) : [];
}

function attr(tag: string, name: string) {
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
}

/** Resolve a relationship target ("../charts/chart1.xml") against the file that references it. */
function resolvePath(from: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = from.split("/").slice(0, -1);
  for (const piece of target.split("/")) {
    if (piece === "..") parts.pop();
    else if (piece !== ".") parts.push(piece);
  }
  return parts.join("/");
}

function decode(text: string) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function tidy(text: string) {
  return text
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
