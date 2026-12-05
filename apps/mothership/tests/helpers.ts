import { expect, type Page } from "@playwright/test";

export const E2E_OWNER_EMAIL = "owner@mothership.test";
export const E2E_OWNER_PASSPHRASE = "playwright test passphrase, not a secret";
export const LOCKED_BASE = "http://127.0.0.1:3101";
export const DEVICE_BASE = "http://127.0.0.1:3102";

export async function signIn(page: Page, path = "/", base = "") {
  await page.goto(base + path);
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel("Owner email").fill(E2E_OWNER_EMAIL);
  await page.getByLabel("Passphrase").fill(E2E_OWNER_PASSPHRASE);
  await page.getByRole("button", { name: "Enter the bridge" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}
