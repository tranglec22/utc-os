import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { E2E_OWNER_EMAIL, E2E_OWNER_PASSPHRASE, LOCKED_BASE, signIn } from "./helpers";

const outDir = process.env.SCREEN_DIR ?? "/workspace/utc-os-v2-notes/screens/v2";
const PHONE_SIZES = [
  ["phone-375x800", 375, 800],
  ["fold-closed-344x882", 344, 882],
  ["fold-open-768x900", 768, 900],
] as const;

test.beforeAll(() => mkdirSync(outDir, { recursive: true }));

async function settle(page: import("@playwright/test").Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

test("not configured: every route is locked, no form, no fake signed-in state", async ({ page, request }) => {
  for (const path of ["/", "/settings", "/rooms/today", "/rooms/bot-city"]) {
    await page.goto(`${LOCKED_BASE}${path}`);
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText("Locked", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Owner email")).toHaveCount(0);
    await expect(page.locator(".vessel")).toHaveCount(0);
  }
  const api = await request.get(`${LOCKED_BASE}/api/anything`, { maxRedirects: 0 });
  expect(api.status()).toBe(401);

  for (const [name, w, h] of PHONE_SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(`${LOCKED_BASE}/login`);
    await settle(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${name} has no horizontal overflow`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${outDir}/login-locked-${name}.png` });
  }
});

test("configured: login screen fits phone, Fold closed, and Fold open", async ({ page }) => {
  for (const [name, w, h] of PHONE_SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/login");
    await expect(page.getByLabel("Owner email")).toBeVisible();
    await settle(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${name} has no horizontal overflow`).toBeLessThanOrEqual(0);
    const box = await page.getByRole("button", { name: "Enter the bridge" }).boundingBox();
    expect(box && box.height >= 44, `${name} sign-in button is a comfortable tap target`).toBeTruthy();
    expect(box && box.y + box.height <= h, `${name} sign-in button is on screen without scrolling`).toBeTruthy();
    await page.screenshot({ path: `${outDir}/login-${name}.png` });
  }
});

test("configured: wrong credentials are refused with one generic message", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/login");
  await page.getByLabel("Owner email").fill(E2E_OWNER_EMAIL);
  await page.getByLabel("Passphrase").fill("wrong passphrase entirely");
  await page.getByRole("button", { name: "Enter the bridge" }).click();
  const alert = page.locator(".login-error");
  await expect(alert).toContainText("don’t match the owner account");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByLabel("Owner email")).toHaveValue(E2E_OWNER_EMAIL);
  await expect(page.getByLabel("Passphrase")).toHaveValue("");
  await settle(page);
  await page.screenshot({ path: `${outDir}/login-error-phone-375x800.png` });

  await page.getByLabel("Owner email").fill("someone-else@mothership.test");
  await page.getByLabel("Passphrase").fill(E2E_OWNER_PASSPHRASE);
  await page.getByRole("button", { name: "Enter the bridge" }).click();
  await expect(page.locator(".login-error")).toContainText("don’t match the owner account");
  expect((await page.context().cookies()).filter((c) => c.name.includes("ms_owner_session"))).toHaveLength(0);
});

test("logout refuses a cross-site POST", async ({ request }) => {
  const res = await request.post("/logout", { headers: { Origin: "https://evil.test" }, maxRedirects: 0 });
  expect(res.status()).toBe(403);
});

test("configured: owner signs in, lands where they were going, and can sign out", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/rooms/today");
  await expect(page).toHaveURL(/\/login\?next=%2Frooms%2Ftoday/);
  await page.getByLabel("Owner email").fill(E2E_OWNER_EMAIL);
  await page.getByLabel("Passphrase").fill(E2E_OWNER_PASSPHRASE);
  await page.getByRole("button", { name: "Enter the bridge" }).click();
  await expect(page).toHaveURL(/\/rooms\/today$/);
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();

  const cookie = (await page.context().cookies()).find((c) => c.name === "ms_owner_session");
  expect(cookie, "session cookie set").toBeTruthy();
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe("Lax");
  expect(await page.evaluate(() => document.cookie)).not.toContain("ms_owner_session");

  // Already signed in: /login bounces to the bridge.
  await page.goto("/login");
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Owner session" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out on this device" }).click();
  await expect(page).toHaveURL(/\/login\?signedOut=1/);
  await expect(page.getByText("Signed out on this device.")).toBeVisible();
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/login/);
});

test("configured: a forged cookie and an off-site redirect target are both rejected", async ({ page, context }) => {
  await context.addCookies([{ name: "ms_owner_session", value: "v1.eyJ2IjoxfQ.forged", url: "http://127.0.0.1:3100" }]);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  await context.clearCookies();

  await page.goto("/login?next=https%3A%2F%2Fevil.test%2F");
  await page.getByLabel("Owner email").fill(E2E_OWNER_EMAIL);
  await page.getByLabel("Passphrase").fill(E2E_OWNER_PASSPHRASE);
  await page.getByRole("button", { name: "Enter the bridge" }).click();
  await expect(page).toHaveURL("http://127.0.0.1:3100/");
});

test("signIn helper works for other specs", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { name: "AXION" })).toBeVisible();
});
