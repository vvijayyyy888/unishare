// Real 404s for materials people can't see: private, hidden, removed and missing
// materials return HTTP 404 with the "no longer available" page and nothing of
// the material, for a logged-out visitor and for another signed-in user; the
// owner still opens them. The file, preview and AI routes agree.
import { randomUUID } from "node:crypto";
import { BASE_URL as BASE, loadEnv, reporter } from "../support/env.mjs";
import { launchBrowser, watchErrors } from "../support/browser.mjs";
import { sessionCookie, testData } from "../support/fixtures.mjs";

loadEnv();
const { check, error, finish } = reporter();
const { admin, makeUser, cleanup } = testData();
const tag = randomUUID().slice(0, 6);
const pageErrors = [];
const UNAVAILABLE = "This material is no longer available";

async function makeMaterial(uploader, title, visibility, status = "active") {
  const { data, error: err } = await admin
    .from("materials")
    .insert({
      title, sector: "Law", material_type: "Lecture", description: `Secret description ${tag}`, visibility, extracted_text: `Secret text ${tag}`,
      file_path: `${uploader}/nf-${tag}/${randomUUID().slice(0, 4)}.pdf`, file_name: `secret-file-${tag}.pdf`, file_size: 1,
      uploader_id: uploader, consent_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (err) throw err;
  if (status !== "active") await admin.from("materials").update({ moderation_status: status }).eq("id", data.id);
  return data.id;
}

async function signIn(browser, user) {
  const page = await (await browser.newContext()).newPage();
  watchErrors(page, user.name, pageErrors);
  await page.goto(`${BASE}/login`);
  await page.fill("#login-email", user.email);
  await page.fill("#login-password", user.password);
  await page.click("form button[type=submit]");
  await page.waitForURL(`${BASE}/browse`, { timeout: 30000 });
  return page;
}

const browser = await launchBrowser();
try {
  const owner = await makeUser("Owner");
  const other = await makeUser("Other user");
  const materials = {
    private: await makeMaterial(owner.id, `Private title ${tag}`, "private"),
    hidden: await makeMaterial(owner.id, `Hidden title ${tag}`, "public", "hidden"),
    removed: await makeMaterial(owner.id, `Removed title ${tag}`, "public", "removed"),
  };
  const titles = { private: "Private title", hidden: "Hidden title", removed: "Removed title" };
  const publicId = await makeMaterial(owner.id, `Public title ${tag}`, "public");
  const missingId = randomUUID();

  // Full page loads: logged out, and as another signed-in user.
  const anonPage = await (await browser.newContext()).newPage();
  watchErrors(anonPage, "logged out", pageErrors);
  const otherPage = await signIn(browser, other);
  for (const [who, page] of [["logged out", anonPage], ["another user", otherPage]]) {
    for (const [label, id] of Object.entries(materials)) {
      const res = await page.goto(`${BASE}/materials/${id}`);
      const html = await res.text();
      const leak = [titles[label], "Secret description", `secret-file-${tag}`, "Secret text"].find((s) => html.includes(s));
      check(`${who}, ${label} material: 404 with the unavailable page`, res.status() === 404 && html.includes(UNAVAILABLE), res.status());
      check(`…no title, description, file name or text in the response`, !leak, leak);
    }
  }
  let res = await anonPage.goto(`${BASE}/materials/${missingId}`);
  check("a material that doesn't exist: 404 with the same page", res.status() === 404 && (await res.text()).includes(UNAVAILABLE), res.status());
  res = await anonPage.goto(`${BASE}/materials/${publicId}`);
  check("logged out, public material: 200", res.status() === 200 && (await res.text()).includes(`Public title ${tag}`), res.status());

  // A client without Fetch Metadata headers (a crawler or link checker) gets the 404 too.
  res = await fetch(`${BASE}/materials/${materials.hidden}`);
  check("a crawler or link checker gets the 404 too", res.status === 404 && !(await res.text()).includes(titles.hidden), res.status);

  // A link inside the app (a Browse card) to a material hidden after the list loaded: the app
  // fetches the page without reloading, shows the same message, and the data it fetches has
  // nothing of the material.
  const cardTitle = `Card title ${tag}`;
  const cardId = await makeMaterial(owner.id, cardTitle, "public");
  await anonPage.goto(`${BASE}/browse?uni=all&q=${encodeURIComponent(cardTitle)}`);
  const card = anonPage.locator(`a[href="/materials/${cardId}"]`).first();
  await card.waitFor({ timeout: 20000 });
  await admin.from("materials").update({ moderation_status: "hidden" }).eq("id", cardId);
  const documentId = () => anonPage.evaluate(() => performance.timeOrigin);
  const before = await documentId();
  const payloads = [];
  const collect = (r) => {
    if (r.url().includes(`/materials/${cardId}`)) payloads.push(r.text().catch(() => ""));
  };
  anonPage.on("response", collect);
  await card.click();
  await anonPage.waitForSelector(`text=${UNAVAILABLE}`, { timeout: 20000 });
  await anonPage.waitForTimeout(500);
  anonPage.off("response", collect);
  check(
    "a link inside the app to a material hidden meanwhile: the unavailable page, without a reload",
    (await documentId()) === before && anonPage.url() === `${BASE}/materials/${cardId}`,
    anonPage.url(),
  );
  const sent = await Promise.all(payloads);
  const navLeak = sent.find((body) => ["Secret description", `secret-file-${tag}`, "Secret text"].some((s) => body.includes(s)));
  check("…and the data the app fetched for it has nothing of the material", sent.length > 0 && !navLeak, `${sent.length} responses`);

  // The owner still opens their own private and hidden materials.
  const ownerPage = await signIn(browser, owner);
  res = await ownerPage.goto(`${BASE}/materials/${materials.private}`);
  check("the owner opens their own private material: 200", res.status() === 200, res.status());
  await ownerPage.waitForSelector(`text=Private title ${tag}`, { timeout: 20000 });
  res = await ownerPage.goto(`${BASE}/materials/${materials.hidden}`);
  check("the owner opens their own hidden material: 200 (with the appeal notice)", res.status() === 200, res.status());

  // API routes answer the same for missing and not-yours (nothing to tell them apart).
  const otherCookie = await sessionCookie(other);
  const api = async (path, cookie = "") => {
    const r = await fetch(`${BASE}${path}`, { headers: { cookie }, redirect: "manual" });
    return [r.status, (await r.text()).slice(0, 120)];
  };
  const [s1, b1] = await api(`/api/materials/${materials.private}/file?i=0`);
  const [s2, b2] = await api(`/api/materials/${missingId}/file?i=0`);
  check("file route, logged out: private and missing both 404, same body", s1 === 404 && s2 === 404 && b1 === b2, `${s1} ${s2}`);
  const [s3, b3] = await api(`/api/materials/${materials.hidden}/file?i=0`, otherCookie);
  const [s4, b4] = await api(`/api/materials/${missingId}/file?i=0`, otherCookie);
  check("file route, another user: hidden and missing both 404, same body", s3 === 404 && s4 === 404 && b3 === b4, `${s3} ${s4}`);
  const [s5] = await api(`/api/materials/${materials.hidden}/preview`);
  check("preview route: hidden → 404", s5 === 404, s5);
  const [s6] = await api(`/api/materials/${materials.private}/preview`, otherCookie);
  check("preview route, another user: private → 404", s6 === 404, s6);
  const ai = async (cookie) =>
    fetch(`${BASE}/api/ai/concepts`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ materialId: materials.hidden, action: "lookup" }),
    });
  check("AI route, logged out: 401 (never reaches the material)", (await ai("")).status === 401);
  const aiOther = await ai(otherCookie);
  const aiBody = await aiOther.text();
  check("AI route, another user: 404 with nothing of the material", aiOther.status === 404 && !aiBody.includes(tag), `${aiOther.status} ${aiBody.slice(0, 60)}`);
  check("no errors in the pages", pageErrors.length === 0, pageErrors[0]);
} catch (err) {
  error(err);
} finally {
  await browser.close();
  const done = await cleanup();
  console.log(`Cleaned up: ${JSON.stringify(done)}`);
  finish();
}
