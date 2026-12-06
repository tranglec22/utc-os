import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { DEVICE_BASE, signIn } from "./helpers";

// Everything on these screens is SAMPLE data with fake titles. No real songs, files or paths.
const outDir = process.env.SCREEN_DIR ?? "/workspace/utc-os-v2-notes/screens/v2";
const SIZES = [
  ["phone-375x800", 375, 800],
  ["fold-closed-344x882", 344, 882],
  ["fold-open-768x900", 768, 900],
] as const;

test.beforeAll(() => mkdirSync(outDir, { recursive: true }));

async function scrollShell(page: Page, selector: string | null) {
  await page.evaluate((sel) => {
    const el = [...document.querySelectorAll<HTMLElement>("*")].find((e) => {
      const o = getComputedStyle(e).overflowY;
      return (o === "auto" || o === "scroll") && e.scrollHeight > e.clientHeight + 40;
    });
    if (!el) return;
    if (sel) document.querySelector(sel)?.scrollIntoView({ block: "start" });
    else el.scrollTop = el.scrollHeight;
  }, selector);
  await page.waitForTimeout(300);
}

test("the release queue fits phone, Fold closed and Fold open, with honest labels (sample data)", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "/rooms/release-queue");
  await expect(page.locator(".storage-badge")).toContainText("Saved to database");
  await expect(page.getByTestId("youtube-status")).toContainText("YouTube: not connected — nothing will upload");
  const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  const api = (url: string, data: unknown, method = "POST") => page.request.fetch(url, { method, headers: { cookie }, data });

  const rows = Array.from({ length: 12 }, (_, i) => ({
    "track#": i + 1,
    title: `Sample Track ${String(i + 1).padStart(2, "0")} (sample)`,
    description: "Sample description",
    visibility: i === 2 ? "unlisted" : "private",
    "file path": `/sample/private/folder/sample-track-${i + 1}.mp4`,
    ready: i !== 9 && i !== 10,
  }));
  const imported = await (await api("/api/release/import", { text: JSON.stringify(rows), template: "<Track Title>" })).json();
  const ids = (n: number[]) => imported.items.filter((i: { trackNo: number }) => n.includes(i.trackNo)).map((i: { id: string }) => i.id);
  let rev = imported.rev as string;
  const op = async (body: Record<string, unknown>) => {
    const res = await (await api("/api/release/ops", { ...body, expectedRev: rev })).json();
    rev = res.rev;
    return res;
  };
  await op({ op: "treatment", ids: ids([4, 8]), treatment: "snippet", clipSeconds: 20 });
  await op({ op: "treatment", ids: ids([12]), treatment: "full" });
  await op({ op: "skip", id: ids([6])[0], skipped: true });
  const scheduled = await op({ op: "schedule", startDate: "2026-12-12", everyDays: 2, time: "18:00" });
  const batch1 = scheduled.batches[0];
  const decided = await api(`/api/release/batches/${batch1.id}`, { decision: "approved", expectedRev: batch1.rev }, "PATCH");
  expect(decided.status()).toBe(200);

  for (const [name, w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/rooms/release-queue");
    await expect(page.getByRole("heading", { name: "YouTube Release Queue", level: 1 })).toBeVisible();
    await expect(page.getByText("Loading…")).toHaveCount(0);
    await expect(page.getByTestId("batch-1-status")).toContainText("Approved — waiting for YouTube connection");
    await expect(page.getByTestId("batch-2-status")).toContainText("Waiting for Cody");
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `release queue ${name} has no horizontal overflow`).toBeLessThanOrEqual(0);
    // Nothing inside the room may poke out past its panel either (the page itself can hide that).
    const poking = await page.evaluate(() => {
      const panel = document.querySelector(".glass-panel")!.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLElement>("article .glass-panel *")].filter((el) => el.getBoundingClientRect().right > panel.right + 1).length;
    });
    expect(poking, `release queue ${name}: nothing pokes out of the panel`).toBe(0);
    await page.screenshot({ path: `${outDir}/room-release-queue-${name}.png` });
    await scrollShell(page, '[data-batch="1"]');
    await page.screenshot({ path: `${outDir}/room-release-queue-${name}-batches.png` });
    await scrollShell(page, '[data-batch="2"]');
    await page.screenshot({ path: `${outDir}/room-release-queue-${name}-waiting.png` });
    await scrollShell(page, null);
    await page.screenshot({ path: `${outDir}/room-release-queue-${name}-lower.png` });
  }
});

test("device fallback look on the phone (sample data)", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "/rooms/release-queue", DEVICE_BASE);
  await expect(page.locator(".storage-badge")).toContainText("Saved on this device");
  const rows = [1, 2, 3, 4, 5].map((n) => ({ "track#": n, title: `Sample Device Track ${n} (sample)`, "file path": `/sample/${n}.mp4`, ready: true }));
  await page.getByLabel("Paste a track list (JSON or CSV)").fill(JSON.stringify(rows));
  await page.getByRole("button", { name: "Import pasted list" }).click();
  await page.getByLabel("Start date").fill("2026-12-12");
  await page.getByRole("button", { name: "Build schedule" }).click();
  await expect(page.getByTestId("batch-1-status")).toContainText("Waiting for Cody");
  await page.getByRole("button", { name: "Approve batch 1" }).click();
  await expect(page.getByTestId("batch-1-status")).toContainText("Approved — waiting for YouTube connection");
  await expect(page.getByText("This is a note on this device only")).toBeVisible();
  await page.waitForTimeout(400);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${outDir}/room-release-queue-device-phone-375x800.png` });
  await scrollShell(page, '[data-batch="1"]');
  await page.screenshot({ path: `${outDir}/room-release-queue-device-phone-375x800-batches.png` });
});
