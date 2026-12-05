import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { signIn } from "./helpers";

const outDir = process.env.SCREEN_DIR ?? "/workspace/utc-os-v2-notes/screens/v2";

test.beforeAll(() => {
  mkdirSync(outDir, { recursive: true });
});

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
}

/** Freeze every running CSS animation at a given time for a clean mid-frame. */
async function freezeAt(page: Page, ms: number) {
  await page.evaluate((t) => {
    for (const a of document.getAnimations()) {
      a.pause();
      a.currentTime = t;
    }
  }, ms);
}

async function startTransition(page: Page, kind: "doors" | "wipe" | "glass") {
  await page.locator(".vessel").evaluate((el, k) => {
    el.classList.remove("is-transitioning", "is-doors", "is-wipe", "is-glass");
    void (el as HTMLElement).offsetWidth;
    el.classList.add("is-transitioning", `is-${k}`);
  }, kind);
}

async function endTransition(page: Page) {
  await page.locator(".vessel").evaluate((el) => {
    el.classList.remove("is-transitioning", "is-doors", "is-wipe", "is-glass");
  });
}

test("v2 screens: Fold cover, unfolded, DeX, transitions, hologram, directory", async ({ page, browser }) => {
  await signIn(page);
  for (const [name, w, h] of [
    ["cover-375x800", 375, 800],
    ["unfolded-768x900", 768, 900],
    ["dex-1280x800", 1280, 800],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "AXION" })).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${outDir}/${name}.png` });
  }

  // Mini-player is in the root shell and must not remount.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await settle(page);
  const playerId = await page.locator(".mini-player").getAttribute("data-player-instance");
  expect(playerId).toBeTruthy();

  // Mid-door transition (doors parting, bloom rising, crest fading).
  await startTransition(page, "doors");
  await freezeAt(page, 400);
  await page.screenshot({ path: `${outDir}/mid-door-1280x800.png` });
  await startTransition(page, "doors");
  await freezeAt(page, 150);
  await page.screenshot({ path: `${outDir}/door-closed-crest-1280x800.png` });
  await endTransition(page);

  await page.setViewportSize({ width: 375, height: 800 });
  await settle(page);
  await startTransition(page, "doors");
  await freezeAt(page, 390);
  await page.screenshot({ path: `${outDir}/mid-door-cover-375x800.png` });
  await endTransition(page);

  // Gold seam wipe and glass slide mid-frames.
  await page.setViewportSize({ width: 1280, height: 800 });
  await settle(page);
  await startTransition(page, "wipe");
  await freezeAt(page, 150);
  await page.screenshot({ path: `${outDir}/mid-wipe-1280x800.png` });
  await startTransition(page, "glass");
  await freezeAt(page, 200);
  await page.screenshot({ path: `${outDir}/mid-glass-1280x800.png` });
  await endTransition(page);

  // Navigate rooms; the player instance must be identical.
  await page.getByRole("link", { name: "Today" }).first().click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible({ timeout: 8000 });
  await page.getByRole("link", { name: "UP2CODE Ops" }).first().click();
  await expect(page.getByRole("heading", { name: "UP2CODE Ops" })).toBeVisible({ timeout: 8000 });
  const playerAfter = await page.locator(".mini-player").getAttribute("data-player-instance");
  expect(playerAfter).toBe(playerId);
  await settle(page);
  await page.screenshot({ path: `${outDir}/room-not-built-1280x800.png` });

  // Room directory (desktop and cover).
  await page.getByRole("button", { name: "All rooms" }).click();
  await expect(page.getByRole("dialog", { name: "Room directory" })).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${outDir}/all-rooms-1280x800.png` });

  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  await settle(page);
  await page.getByRole("button", { name: "Rooms" }).click();
  await expect(page.getByRole("dialog", { name: "Room directory" })).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${outDir}/all-rooms-cover-375x800.png` });

  // Hologram close-up at high pixel density.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 3 });
  const close = await ctx.newPage();
  await signIn(close);
  await close.goto("/");
  await expect(close.getByRole("heading", { name: "AXION" })).toBeVisible();
  await settle(close);
  await close.locator(".holo-ring-row").screenshot({ path: `${outDir}/hologram-closeup.png` });
  await close.locator(".holo-link").first().screenshot({ path: `${outDir}/hologram-single.png` });
  await ctx.close();
});
