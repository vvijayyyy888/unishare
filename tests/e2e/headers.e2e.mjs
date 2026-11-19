// Security headers are sent, and the main flows run without Content Security
// Policy violations: sign-up and login pages, a PDF upload and the PDF viewer, a
// PowerPoint preview, mind map export, converting in the browser, and Browse
// suggestions. Temporary account and upload, deleted afterwards.
//   E2E_PROD=1        the app is a production build (expect HSTS); https URLs imply it
//   E2E_SERVER_LOG    the app's log file: also check the CSP reports the server logged
import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { BASE_URL as BASE, ROOT, loadEnv, reporter } from "../support/env.mjs";
import { launchBrowser } from "../support/browser.mjs";
import { testData } from "../support/fixtures.mjs";

loadEnv();
const { check, skip, error, finish } = reporter();
const { admin, makeUser, cleanup } = testData();
const { PDFDocument, StandardFonts } = createRequire(join(ROOT, "package.json"))("pdf-lib");
const PROD = process.env.E2E_PROD === "1" || BASE.startsWith("https://");
const SERVER_LOG = process.env.E2E_SERVER_LOG;
const logStart = SERVER_LOG ? statSync(SERVER_LOG).size : 0;
const violations = [];
const pageErrors = [];

function watch(page, label) {
  page.on("console", (m) => {
    const text = m.text();
    if (/Content Security Policy|Report Only/i.test(text)) violations.push(`${label}: ${text.slice(0, 240)}`);
    else if (m.type() === "error" && !/Failed to load resource|favicon/.test(text)) pageErrors.push(`${label}: ${text.slice(0, 160)}`);
  });
  page.on("pageerror", (e) => pageErrors.push(`${label}: ${e.message}`));
}

/** A public, active material in the project whose first file has a ready PDF preview of a PowerPoint or Word file. */
async function findPreview() {
  const { data } = await admin
    .from("material_files")
    .select("material_id, file_type, materials!inner(visibility, moderation_status)")
    .eq("preview_status", "ready")
    .eq("sort_order", 0)
    .eq("materials.visibility", "public")
    .eq("materials.moderation_status", "active")
    .limit(1);
  return data?.[0]?.material_id;
}

/** A public, active material with a generated mind map already saved (opening it makes no AI call). */
async function findMindMap() {
  const { data } = await admin
    .from("ai_outputs")
    .select("material_id, materials!inner(visibility, moderation_status)")
    .eq("tool", "mindmap")
    .eq("options_key", "v1:format=xmind")
    .eq("materials.visibility", "public")
    .eq("materials.moderation_status", "active")
    .limit(1);
  return data?.[0]?.material_id;
}

const browser = await launchBrowser();
try {
  // ---- Headers ----
  const home = await fetch(`${BASE}/`);
  const h = home.headers;
  check("X-Frame-Options: DENY", h.get("x-frame-options") === "DENY", h.get("x-frame-options"));
  check("Referrer-Policy: strict-origin-when-cross-origin", h.get("referrer-policy") === "strict-origin-when-cross-origin", h.get("referrer-policy"));
  check("X-Content-Type-Options: nosniff", h.get("x-content-type-options") === "nosniff");
  const permissions = h.get("permissions-policy") ?? "";
  check("Permissions-Policy turns off the camera and microphone", /camera=\(\)/.test(permissions) && /microphone=\(\)/.test(permissions), permissions);
  const enforced = h.get("content-security-policy");
  const csp = enforced ?? h.get("content-security-policy-report-only") ?? "";
  check(
    `Content Security Policy sent (${enforced ? "enforced" : "report-only"}), with frame-ancestors 'none' and a report URI`,
    /frame-ancestors 'none'/.test(csp) && /report-uri \/api\/csp-report/.test(csp) && /object-src 'none'/.test(csp),
    csp.slice(0, 90),
  );
  const hsts = h.get("strict-transport-security");
  check(PROD ? "HSTS sent (production)" : "no HSTS from the dev server (production only)", PROD ? /max-age=63072000/.test(hsts ?? "") : !hsts, hsts);
  const api = await fetch(`${BASE}/api/ai/usage`);
  check(
    "API responses get the headers too, without a page policy",
    api.headers.get("x-content-type-options") === "nosniff" && !api.headers.get("content-security-policy-report-only") && !api.headers.get("content-security-policy"),
  );
  const report = await fetch(`${BASE}/api/csp-report`, {
    method: "POST",
    headers: { "content-type": "application/csp-report" },
    body: JSON.stringify({ "csp-report": { "violated-directive": "e2e-test-directive", "blocked-uri": "https://example.com/x?token=e2e-secret", "document-uri": `${BASE}/test` } }),
  });
  check("the report endpoint accepts a report (204)", report.status === 204, report.status);

  // ---- Sign-up page and login ----
  const user = await makeUser("Headers check");
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  watch(page, "app");
  await page.goto(`${BASE}/signup`);
  await page.waitForSelector("#signup-university");
  check("the sign-up page renders", true);
  await page.goto(`${BASE}/login`);
  await page.fill("#login-email", user.email);
  await page.fill("#login-password", user.password);
  await page.click("form button[type=submit]");
  await page.waitForURL(`${BASE}/browse`, { timeout: 30000 });
  check("login works", true);

  // ---- Upload a PDF (private), then view it ----
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage().drawText("Security headers check: sorting algorithms and data structures.", { x: 50, y: 700, size: 14, font });
  await page.goto(`${BASE}/upload`);
  await page.waitForSelector("text=Uploading as", { timeout: 20000 }); // the form is interactive (signed-in user loaded)
  await page.setInputFiles("#upload-file", { name: "csp-check.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) });
  await page.waitForSelector("text=csp-check.pdf");
  await page.selectOption("#upload-materialType", "Lecture");
  await page.click("#upload-course");
  await page.click("[role=option]:has-text('Not for a specific course')");
  await page.fill("#upload-description", "Headers check upload");
  await page.check("input[name=visibility][value=private]", { force: true });
  await page.check("#upload-consent");
  await page.click("form button[type=submit]");
  await page.waitForURL(/\/materials\/[0-9a-f-]{36}/, { timeout: 90000 });
  await page.waitForSelector("canvas", { timeout: 30000 });
  check("upload works, and the PDF viewer draws the uploaded PDF", true);

  // ---- A PowerPoint or Word preview (only one that's already converted: no conversion credits) ----
  const previewId = await findPreview();
  if (!previewId) {
    skip("an Office preview opens in the PDF viewer", "no public material with a ready preview in this project");
  } else {
    await page.goto(`${BASE}/materials/${previewId}`);
    await page.waitForSelector("canvas", { timeout: 30000 });
    check("an Office preview opens in the PDF viewer", true);
  }

  // ---- Mind map export (a saved map: no AI call) ----
  const mapId = await findMindMap();
  if (!mapId) {
    skip("mind map export as PNG and PDF", "no public material with a generated mind map in this project");
  } else {
    await page.goto(`${BASE}/materials/${mapId}`);
    await page.click("button:has-text('Mind map')");
    await page.waitForSelector(".react-flow__node", { timeout: 30000 });
    for (const format of ["PNG", "PDF"]) {
      await page.click("summary[aria-label='Download']");
      const [download] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), page.click(`details[open] button:has-text('${format}')`)]);
      check(`mind map export as ${format}`, new RegExp(`\\.${format}$`, "i").test(download.suggestedFilename()), download.suggestedFilename());
    }
  }

  // ---- Convert in the browser (PNG → PDF: no conversion credits) ----
  await page.goto(`${BASE}/convert`);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.setInputFiles("input[type=file]", { name: "pixel.png", mimeType: "image/png", buffer: png });
  await page.locator("select").first().selectOption("pdf");
  await page.click("button:has-text('Convert')");
  await page.waitForSelector("a[download]:has-text('Download')", { timeout: 30000 });
  check("Convert: PNG to PDF in the browser", true);

  // ---- Browse search suggestions (Supabase called from the browser) ----
  await page.goto(`${BASE}/browse?uni=all`);
  await page.fill("#materials-search", "경성");
  await page.waitForSelector("[role=option]:has-text('경성대학교')", { timeout: 15000 });
  check("Browse search suggestions load", true);
  await page.waitForTimeout(1500); // let late reports arrive

  check("no Content Security Policy violations in the browser", violations.length === 0, violations[0]);
  check("no errors in the pages", pageErrors.length === 0, pageErrors[0]);
} catch (err) {
  error(err);
} finally {
  await browser.close();
  const done = await cleanup();
  console.log(`Cleaned up: ${JSON.stringify(done)}`);
  if (SERVER_LOG) {
    const log = readFileSync(SERVER_LOG).subarray(logStart).toString("utf8"); // logStart is in bytes
    const reports = log.split(/\r?\n/).filter((l) => l.includes("[csp]") && !l.includes("e2e-test-directive"));
    check("no CSP violations reported to the server", reports.length === 0, reports[0]?.slice(0, 100));
    check("the report endpoint drops query strings (no tokens in the log)", log.includes("e2e-test-directive") && !log.includes("e2e-secret"));
  } else {
    skip("CSP reports in the server log", "set E2E_SERVER_LOG to the app's log file to check them");
  }
  for (const v of [...new Set(violations)].slice(0, 10)) console.log(`  CSP: ${v}`);
  for (const e of [...new Set(pageErrors)].slice(0, 10)) console.log(`  Page error: ${e}`);
  finish();
}
