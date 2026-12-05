import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { DEVICE_BASE, signIn } from "./helpers";

const outDir = process.env.SCREEN_DIR ?? "/workspace/utc-os-v2-notes/screens/v2";
const SIZES = [
  ["phone-375x800", 375, 800],
  ["fold-closed-344x882", 344, 882],
  ["fold-open-768x900", 768, 900],
] as const;

test.beforeAll(() => mkdirSync(outDir, { recursive: true }));

test("data rooms fit phone, Fold closed, Fold open, and the labels are honest", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "/rooms/today");
  await page.getByLabel("Focus").fill("Ship owner login");
  await page.getByLabel("Commitment").fill("Nothing goes out without Cody");
  await page.getByLabel("Key tasks (one per line)").fill("Review the diff\nRun every check");
  await page.getByRole("button", { name: "Save Today" }).click();
  await expect(page.locator(".storage-badge")).toContainText("Saved just now");
  await page.getByLabel("Add to Goals").fill("Phase 2 data layer");
  await page.getByRole("button", { name: "Add" }).nth(1).click();

  for (const [name, w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    for (const [slug, path] of [["today-db", "/rooms/today"], ["second-brain-db", "/rooms/second-brain"], ["settings-db", "/settings"]] as const) {
      await page.goto(path);
      await expect(page.locator(".storage-badge")).toContainText("Saved to database");
      if (slug === "second-brain-db") {
        await expect(page.getByRole("heading", { name: "Second Brain" })).toBeVisible();
      }
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(500);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${slug} ${name} has no horizontal overflow`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${outDir}/${slug}-${name}.png`, fullPage: true });
    }
  }
});

test("device fallback screens", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "/rooms/second-brain", DEVICE_BASE);
  await page.getByLabel("Memory", { exact: true }).fill("Kept on this phone");
  await page.getByRole("button", { name: "Save memory" }).click();
  await expect(page.getByText("Kept on this phone")).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${outDir}/second-brain-device-phone-375x800.png`, fullPage: true });
  await page.goto(`${DEVICE_BASE}/rooms/today`);
  await expect(page.locator(".storage-badge")).toContainText("Saved on this device");
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${outDir}/today-device-phone-375x800.png`, fullPage: true });
});
