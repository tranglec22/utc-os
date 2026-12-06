import { test, expect, type Page, type APIRequestContext } from "@playwright/test";
import { DEVICE_BASE, signIn } from "./helpers";
import { E2E_MANIFEST_TITLES } from "./e2e-manifest";

// All titles here are SAMPLE data. Nothing real, nothing private.
const badge = (page: Page) => page.locator(".storage-badge");
const device = (page: Page, key: string) => page.evaluate((k) => window.localStorage.getItem(`utcos-mothership:${k}`), key);
const cookieHeader = async (page: Page) => (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
const NIL = "00000000-0000-4000-8000-000000000000";
const stamp = () => Date.now().toString().slice(-6);

type Snap = { items: { id: string; trackNo: number | null; skipped: boolean; batchNo: number | null; rev: string; trackTitle: string }[]; batches: { id: string; batchNo: number; status: string; rev: string }[]; rev: string };

async function get(request: APIRequestContext, cookie: string): Promise<Snap> {
  return (await request.get("/api/release", { headers: { cookie } })).json();
}
function sampleRows(n: number, ready = true) {
  // No track numbers on purpose: rows without one are always added, so tests never collide with each other.
  const tag = stamp();
  return Array.from({ length: n }, (_, i) => ({ title: `Sample ${tag} Song ${i + 1} (sample)`, description: "Sample", visibility: "private", "file path": `/sample/private/${i + 1}.mp4`, ready }));
}
/** Skips every other undecided video so the batches in a test hold only that test's videos. */
async function isolate(request: APIRequestContext, cookie: string, mine: string[]) {
  let snap = await get(request, cookie);
  const decided = new Set(snap.batches.filter((b) => b.status !== "waiting").map((b) => b.batchNo));
  for (const item of snap.items) {
    if (mine.includes(item.trackTitle) || item.skipped || (item.batchNo !== null && decided.has(item.batchNo))) continue;
    const res = await request.post("/api/release/ops", { headers: { cookie }, data: { op: "skip", id: item.id, skipped: true, expectedRev: snap.rev } });
    expect(res.status()).toBe(200);
    snap = await res.json();
  }
}

test.describe("release queue API is owner-only, same-origin, and has no upload path", () => {
  test("no session: 401 on every route", async ({ request }) => {
    expect((await request.get("/api/release", { maxRedirects: 0 })).status()).toBe(401);
    expect((await request.get("/api/release/status", { maxRedirects: 0 })).status()).toBe(401);
    for (const url of ["/api/release/import", "/api/release/ops", "/api/release/copy"]) expect((await request.post(url, { data: {} })).status(), url).toBe(401);
    expect((await request.patch(`/api/release/items/${NIL}`, { data: {} })).status()).toBe(401);
    expect((await request.delete(`/api/release/items/${NIL}`)).status()).toBe(401);
    expect((await request.patch(`/api/release/batches/${NIL}`, { data: {} })).status()).toBe(401);
  });

  test("signed in: cross-site writes 403, public refused, forged fields ignored, YouTube not connected, no upload route", async ({ page, request }) => {
    await signIn(page);
    const cookie = await cookieHeader(page);
    const evil = { cookie, origin: "https://evil.example" };
    for (const url of ["/api/release/import", "/api/release/ops", "/api/release/copy"]) expect((await request.post(url, { headers: evil, data: {} })).status(), url).toBe(403);
    expect((await request.patch(`/api/release/items/${NIL}`, { headers: evil, data: {} })).status()).toBe(403);
    expect((await request.delete(`/api/release/items/${NIL}`, { headers: evil })).status()).toBe(403);
    expect((await request.patch(`/api/release/batches/${NIL}`, { headers: evil, data: { decision: "approved", expectedRev: "waiting" } })).status()).toBe(403);

    const status = await (await request.get("/api/release/status", { headers: { cookie } })).json();
    expect(status.youtube.connected).toBe(false);
    expect(status.otherPlatforms).toEqual({ tiktok: "not connected", instagramReels: "not connected" });
    expect(JSON.stringify(status)).not.toContain("mothership-e2e-release");

    for (const url of ["/api/release/upload", "/api/release/publish", "/api/release/youtube"]) {
      expect((await request.post(url, { headers: { cookie }, data: {} })).status(), url).toBe(404);
    }

    const pub = await request.post("/api/release/import", { headers: { cookie }, data: { text: JSON.stringify([{ title: "x (sample)", visibility: "public" }]) } });
    expect(pub.status()).toBe(400);
    expect((await pub.json()).error).toBe("visibility-not-allowed");
    expect((await request.post("/api/release/import", { headers: { cookie }, data: { text: "" } })).status()).toBe(400);

    const rows = sampleRows(2);
    const made = await (await request.post("/api/release/import", { headers: { cookie }, data: { text: JSON.stringify(rows) } })).json();
    const item = made.items.find((i: { trackTitle: string }) => i.trackTitle === rows[0].title);
    expect(item.visibility).toBe("private");
    const pubEdit = await request.patch(`/api/release/items/${item.id}`, { headers: { cookie }, data: { changes: { visibility: "public" }, expectedRev: item.rev } });
    expect(pubEdit.status()).toBe(400);
    const forged = await request.patch(`/api/release/items/${item.id}`, { headers: { cookie }, data: { changes: { batchNo: 1, ready: false, destination: "tiktok" }, expectedRev: item.rev } });
    expect(forged.status()).toBe(400);
    const noRev = await request.patch(`/api/release/items/${item.id}`, { headers: { cookie }, data: { changes: { description: "x" } } });
    expect(noRev.status()).toBe(400);
    const badDecision = await request.patch(`/api/release/batches/${NIL}`, { headers: { cookie }, data: { decision: "uploaded", expectedRev: "waiting" } });
    expect(badDecision.status()).toBe(400);
  });
});

test("Release queue: import, schedule, edit, approve a batch by hand. It stays 'waiting for YouTube connection'", async ({ page, request }) => {
  await signIn(page, "/rooms/release-queue");
  await expect(badge(page)).toContainText("Saved to database");
  await expect(page.getByTestId("youtube-status")).toContainText("YouTube: not connected — nothing will upload");
  const rows = sampleRows(4);
  const titles = rows.map((r) => r.title);
  await page.getByLabel("Paste a track list (JSON or CSV)").fill(JSON.stringify(rows));
  await page.getByRole("button", { name: "Import pasted list" }).click();
  await expect(page.locator("li", { hasText: titles[0] }).first()).toContainText("File ready");
  // The default title is exactly the track title.
  await expect(page.getByLabel(`Select ${titles[0]}`)).toBeVisible();
  const cookie = await cookieHeader(page);
  await isolate(request, cookie, titles);
  await page.reload();
  await expect(page.getByLabel(`Select ${titles[0]}`)).toBeVisible();

  await page.getByLabel("Start date").fill("2027-01-04");
  await page.getByRole("button", { name: /Build schedule|Rebuild schedule/ }).click();
  const batch = page.locator("section.batch", { has: page.getByLabel(`Select ${titles[0]}`) });
  await expect(batch).toContainText("Waiting for Cody");
  await expect(batch.locator("li").nth(0)).toContainText("Mon, Jan 4, 2027, 6:00 PM ET");
  await expect(batch.locator("li").nth(1)).toContainText("Wed, Jan 6, 2027, 6:00 PM ET");
  await expect(batch.locator("li").nth(3)).toContainText("Sun, Jan 10, 2027, 6:00 PM ET");
  await expect(batch.locator("li").nth(0)).toContainText("private · Visualizer");

  // Move the second song earlier: songs trade places, the dates stay in order.
  await batch.getByLabel(`Move ${titles[1]} earlier`).click();
  await expect(batch.locator("li").nth(0)).toContainText(titles[1]);
  await expect(batch.locator("li").nth(0)).toContainText("Mon, Jan 4, 2027, 6:00 PM ET");

  // Treatment in bulk: two snippets.
  const snippetsBefore = Number(await page.locator('[data-count="snippet"] strong').innerText());
  await page.getByLabel(`Select ${titles[2]}`).check();
  await page.getByLabel(`Select ${titles[3]}`).check();
  await page.getByLabel("Treatment for the chosen videos").selectOption("snippet");
  await page.getByLabel("Snippet seconds for the chosen videos").fill("22");
  await page.getByRole("button", { name: "Apply to 2 selected" }).click();
  const row = page.locator("li", { hasText: titles[2] });
  await expect(row).toContainText("Format: vertical short");
  await expect(row).toContainText("Destination: YouTube Shorts");
  await expect(row).toContainText("TikTok and Instagram Reels: not connected");
  await expect(row).toContainText("22 s");
  await expect(page.locator('[data-count="snippet"] strong')).toHaveText(String(snippetsBefore + 2));

  // One video, edited by hand: public is not on offer.
  await batch.getByLabel(`Edit ${titles[0]}`).click();
  const vis = await page.getByLabel(`Visibility for ${titles[0]}`).locator("option").allTextContents();
  expect(vis).toEqual(["private", "unlisted"]);
  await page.getByLabel(`Visibility for ${titles[0]}`).selectOption("unlisted");
  await page.getByLabel(`Video title for ${titles[0]}`).fill(`${titles[0]} – Lil Wiz-Nap`);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator("li", { hasText: `${titles[0]} – Lil Wiz-Nap` })).toContainText("unlisted");

  // Approve by hand. Final. Locks the videos. Nothing uploads.
  await batch.getByRole("button", { name: /Approve batch/ }).click();
  await expect(batch).toContainText("Approved — waiting for YouTube connection");
  await expect(batch).toContainText("Approved by owner@mothership.test");
  await expect(batch).toContainText("Nothing has been uploaded");
  await expect(batch.getByRole("button", { name: /Approve batch|Reject batch/ })).toHaveCount(0);
  await expect(batch.locator("li").first()).toContainText("Locked — batch decided");
  await expect(batch.getByRole("button", { name: /^Edit|^Skip|^Remove/ })).toHaveCount(0);
  expect(await device(page, "release-queue")).toBeNull();
  await page.reload();
  await expect(page.locator("section.batch", { has: page.getByLabel(`Select ${titles[0]} – Lil Wiz-Nap`) })).toContainText("Approved — waiting for YouTube connection");
});

test("Release queue: a batch decision is a race with one winner, and a batch that isn't ready can't be approved", async ({ page, browser, request }) => {
  await signIn(page, "/rooms/release-queue");
  const cookie = await cookieHeader(page);
  const rows = sampleRows(4);
  const titles = rows.map((r) => r.title);
  const imp = await request.post("/api/release/import", { headers: { cookie }, data: { text: JSON.stringify(rows) } });
  expect(imp.status(), await imp.text()).toBe(200);
  await isolate(request, cookie, titles);
  await page.reload();
  await page.getByLabel("Start date").fill("2027-02-01");
  await page.getByRole("button", { name: /Build schedule|Rebuild schedule/ }).click();
  const batch = page.locator("section.batch", { has: page.getByLabel(`Select ${titles[0]}`) });
  await expect(batch).toContainText("Waiting for Cody");

  const other = await browser.newContext();
  const page2 = await other.newPage();
  await signIn(page2, "/rooms/release-queue");
  const batch2 = page2.locator("section.batch", { has: page2.getByLabel(`Select ${titles[0]}`) });
  await batch2.getByRole("button", { name: /Reject batch/ }).click();
  await expect(batch2).toContainText("Rejected");
  await other.close();

  await batch.getByRole("button", { name: /Approve batch/ }).click();
  await expect(page.locator(".import-msg.err")).toContainText("already decided");
  await expect(page.locator("section.batch", { has: page.getByLabel(`Select ${titles[0]}`) })).toContainText("Rejected");

  // Not ready: the Approve button is off and the API says 409.
  const notReady = sampleRows(1, false);
  const imp2 = await request.post("/api/release/import", { headers: { cookie }, data: { text: JSON.stringify(notReady) } });
  expect(imp2.status(), await imp2.text()).toBe(200);
  await isolate(request, cookie, [notReady[0].title]);
  let snap = await get(request, cookie);
  const sched = await request.post("/api/release/ops", { headers: { cookie }, data: { op: "schedule", startDate: "2027-03-01", expectedRev: snap.rev } });
  snap = await sched.json();
  const mine = snap.items.find((i) => i.trackTitle === notReady[0].title)!;
  const b = snap.batches.find((x) => x.batchNo === mine.batchNo)!;
  const res = await request.patch(`/api/release/batches/${b.id}`, { headers: { cookie }, data: { decision: "approved", expectedRev: b.rev } });
  expect(res.status()).toBe(409);
  expect((await res.json()).error).toBe("batch-not-ready");
  await page.reload();
  const card = page.locator("section.batch", { has: page.getByLabel(`Select ${notReady[0].title}`) });
  await expect(card.getByRole("button", { name: /Approve batch/ })).toBeDisabled();
  await expect(card).toContainText("not ready");
});

test("Release queue: the server manifest feeds the queue and no folder path ever reaches the screen", async ({ page }) => {
  await signIn(page, "/rooms/release-queue");
  await expect(page.getByRole("button", { name: "Read the server manifest" })).toBeEnabled();
  await page.getByRole("button", { name: "Read the server manifest" }).click();
  for (const t of E2E_MANIFEST_TITLES) await expect(page.locator("li", { hasText: t })).toBeVisible();
  await expect(page.locator(".storage-badge-note")).toContainText("3 new");
  const body = await page.locator("main, body").first().innerText();
  expect(body).not.toContain("/sample/private");
  expect(body).not.toContain("mothership-e2e-release");
  await expect(page.locator("li", { hasText: E2E_MANIFEST_TITLES[2] })).toContainText("File not ready");
  await expect(page.locator("li", { hasText: E2E_MANIFEST_TITLES[0] })).toContainText("manifest-sample-1.mp4");
  await page.getByRole("button", { name: "Read the server manifest" }).click();
  await expect(page.locator(".storage-badge-note")).toContainText("0 new");
  await expect(page.locator("li", { hasText: E2E_MANIFEST_TITLES[0] })).toHaveCount(1);
});

test.describe("without a database the queue says so and keeps its plan on this device", () => {
  test("device: import, schedule, approve is only a note, nothing is shared", async ({ page }) => {
    await signIn(page, "/rooms/release-queue", DEVICE_BASE);
    await expect(badge(page)).toContainText("Saved on this device");
    await expect(page.getByTestId("youtube-status")).toContainText("YouTube: not connected — nothing will upload");
    await expect(page.getByTestId("youtube-status")).toContainText("notes on this device, not authorization");
    await expect(page.getByRole("button", { name: "Read the server manifest" })).toHaveCount(0);
    const rows = sampleRows(5);
    await page.getByLabel("Paste a track list (JSON or CSV)").fill(JSON.stringify(rows));
    await page.getByLabel("Title template").fill("<Track Title> – Lil Wiz-Nap");
    await page.getByRole("button", { name: "Import pasted list" }).click();
    await expect(page.locator("li", { hasText: rows[0].title })).toContainText(`${rows[0].title} – Lil Wiz-Nap`);
    await expect(page.locator('[data-count="visualizer"] strong')).toHaveText("5");
    await page.getByLabel("Start date").fill("2026-12-12");
    await page.getByLabel("Days between videos").fill("2");
    await page.getByRole("button", { name: "Build schedule" }).click();
    await expect(page.getByTestId("batch-1-status")).toContainText("Waiting for Cody");
    await expect(page.getByTestId("batch-2-status")).toContainText("Waiting for Cody");
    await expect(page.locator('section[data-batch="1"] li').nth(3)).toContainText("Fri, Dec 18, 2026, 6:00 PM ET");
    await expect(page.locator('section[data-batch="2"] li')).toHaveCount(1);
    await page.getByRole("button", { name: "Approve batch 1" }).click();
    await expect(page.getByTestId("batch-1-status")).toContainText("Approved — waiting for YouTube connection");
    await expect(page.locator('section[data-batch="1"]')).toContainText("note on this device only");
    await expect(page.getByRole("button", { name: "Approve batch 1" })).toHaveCount(0);
    expect(await device(page, "release-queue")).toContain("Lil Wiz-Nap");
    await page.reload();
    await expect(page.getByTestId("batch-1-status")).toContainText("Approved");
    await expect(page.getByRole("button", { name: /Copy this device/ })).toHaveCount(0);
  });
});

test("copy from device: the queue saved on a phone is copied once, without dates or decisions", async ({ page, request }) => {
  await signIn(page, "/");
  const cookie = await cookieHeader(page);
  const tag = stamp();
  const title = `Sample Offline ${tag} (sample)`;
  await page.evaluate(
    ({ title }) => {
      const now = new Date().toISOString();
      const item = { id: "dev-offline-1", position: 1, trackNo: null, trackTitle: title, videoTitle: title, titleCustom: false, description: "", visibility: "private", treatment: "snippet", destination: "youtube_shorts", clipSeconds: 18, fileLabel: "offline.mp4", ready: true, skipped: false, scheduledAt: "2026-12-12T23:00:00.000Z", batchNo: 1, createdAt: now, rev: "device" };
      const batch = { id: "dev-b1", batchNo: 1, status: "approved", decidedBy: "this device", decidedAt: now, rev: "approved" };
      window.localStorage.setItem("utcos-mothership:release-queue", JSON.stringify({ items: [item], batches: [batch] }));
    },
    { title },
  );
  await page.goto("/rooms/release-queue");
  await expect(page.getByText("1 item is saved on this device")).toBeVisible();
  await expect(page.locator("li", { hasText: title })).toHaveCount(0);
  await page.getByRole("button", { name: "Copy this device’s queue to the database" }).click();
  const row = page.locator("li", { hasText: title });
  await expect(row).toContainText("No date yet");
  await expect(row).toContainText("Format: vertical short");
  await expect(row).toContainText("18 s");
  await expect(page.locator(".storage-badge-note")).toContainText("Dates and decisions are not copied");
  await page.getByRole("button", { name: "Copy this device’s queue to the database" }).click();
  await expect(page.locator("li", { hasText: title })).toHaveCount(1);
  const snap = await get(request, cookie);
  expect(snap.items.filter((i) => i.trackTitle === title)).toHaveLength(1);
  expect(await device(page, "release-queue")).toContain(title);
});
