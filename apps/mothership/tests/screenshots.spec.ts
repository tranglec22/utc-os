import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";

const outDir = "/workspace/utc-os-v2-notes/screens";

test.beforeAll(() => {
  mkdirSync(outDir, { recursive: true });
});

test("cover, unfolded, desktop, and a mid-transition frame", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("AXION")).toBeVisible();
  await page.waitForTimeout(400);

  await page.setViewportSize({ width: 375, height: 800 });
  await page.screenshot({ path: `${outDir}/cover-375x800.png`, animations: "disabled" });

  await page.setViewportSize({ width: 768, height: 900 });
  await page.screenshot({ path: `${outDir}/unfolded-768x900.png`, animations: "disabled" });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: `${outDir}/dex-1280x800.png`, animations: "disabled" });

  const playerId = await page.locator(".mini-player").getAttribute("data-player-instance");
  expect(playerId).toBeTruthy();

  // Mid-transition frame: kick a room change and capture while doors/wipe run.
  await page.locator(".vessel").evaluate((el) => {
    el.classList.add("is-transitioning", "is-doors");
  });
  await page.waitForTimeout(180);
  await page.screenshot({ path: `${outDir}/mid-transition-doors.png` });
  await page.locator(".vessel").evaluate((el) => {
    el.classList.remove("is-transitioning", "is-doors");
  });

  await page.getByRole("link", { name: "Today" }).first().click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible({ timeout: 8000 });
  const playerIdAfter = await page.locator(".mini-player").getAttribute("data-player-instance");
  expect(playerIdAfter).toBe(playerId);
});
