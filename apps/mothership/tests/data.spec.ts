import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEVICE_BASE, signIn } from "./helpers";

// Playwright runs from apps/mothership.
const FIXTURE = join(process.cwd(), "../../tests/fixtures/utcos-shell-backup-v1.json");

const badge = (page: Page) => page.locator(".storage-badge");
const deviceStore = (page: Page, key: string) => page.evaluate((k) => window.localStorage.getItem(`utcos-mothership:${k}`), key);

test.describe("API is owner-only", () => {
  test("no session: every data route answers 401, nothing is readable or writable", async ({ request }) => {
    for (const path of ["/api/storage/status", "/api/documents/today", "/api/documents/export", "/api/memories"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(401);
    }
    for (const [path, data] of [
      ["/api/documents/today", { value: { focus: "nope" } }],
      ["/api/documents/import", {}],
      ["/api/memories", { title: "nope" }],
    ] as const) {
      const res = path === "/api/documents/today" ? await request.put(path, { data }) : await request.post(path, { data });
      expect(res.status(), path).toBe(401);
    }
  });

  test("signed in: cross-site writes are refused and unknown documents are not stored", async ({ page, request }) => {
    await signIn(page);
    const cookies = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
    const forged = await request.put("/api/documents/today", {
      headers: { cookie: cookies, origin: "https://evil.example" },
      data: { value: { focus: "forged" } },
    });
    expect(forged.status()).toBe(403);
    const credential = await request.put("/api/documents/aiKey", {
      headers: { cookie: cookies },
      data: { value: "sk-never" },
    });
    expect(credential.status()).toBe(404);
    // The forged write above must not have landed.
    const read = await request.get("/api/documents/today", { headers: { cookie: cookies } });
    expect(read.status()).toBe(200);
    const doc = (await read.json()).document;
    expect(JSON.stringify(doc)).not.toContain("forged");
  });
});

test("database connected: Today saves to the database and survives a reload", async ({ page }) => {
  await signIn(page, "/rooms/today");
  await expect(badge(page)).toContainText("Saved to database");

  await page.getByLabel("Focus").fill("Ship owner login");
  await page.getByLabel("Key tasks (one per line)").fill("write tests\nrun checks");
  await page.getByRole("button", { name: "Save Today" }).click();
  await expect(badge(page)).toContainText("Saved to database");
  await expect(badge(page)).toContainText("Saved just now");

  await page.getByLabel("Add to Habits").fill("Stretch");
  await page.getByRole("button", { name: "Add" }).first().click();
  await expect(page.getByText("Stretch")).toBeVisible();

  // The data lives in the database, not on the device.
  expect(await deviceStore(page, "today")).toBeNull();
  expect(await deviceStore(page, "habits")).toBeNull();

  await page.reload();
  await expect(page.getByLabel("Focus")).toHaveValue("Ship owner login");
  await expect(page.getByLabel("Key tasks (one per line)")).toHaveValue("write tests\nrun checks");
  await expect(page.getByText("Stretch")).toBeVisible();
  await expect(badge(page)).toContainText("Saved to database");

  // A brand-new browser profile signs in and sees the same data: it really is on the server.
  const other = await page.context().browser()!.newContext();
  const page2 = await other.newPage();
  await signIn(page2, "/rooms/today");
  await expect(page2.getByLabel("Focus")).toHaveValue("Ship owner login");
  await other.close();
});

test("database connected: data already on the device is flagged and copied only when asked", async ({ page }) => {
  await signIn(page, "/rooms/second-brain");
  await page.evaluate(() => {
    window.localStorage.setItem(
      "utcos-mothership:memories",
      JSON.stringify([{ id: "lm1", title: "Saved on the phone", detail: "offline", local: true }]),
    );
  });
  await page.reload();
  await expect(page.getByText("1 memory is saved on this device")).toBeVisible();
  await expect(page.getByText("Saved on the phone")).toHaveCount(0); // not in the database list yet

  await page.getByRole("button", { name: /Copy this device’s memories/ }).click();
  await expect(page.getByText("Copied 1 to the database")).toBeVisible();
  await expect(page.getByText("Saved on the phone")).toBeVisible();
  // The device copy is left alone, and a second copy does not duplicate.
  expect(await deviceStore(page, "memories")).toContain("Saved on the phone");
  await page.getByRole("button", { name: /Copy this device’s memories/ }).click();
  await expect(page.getByText("were already there")).toBeVisible();
  await expect(page.getByText("Saved on the phone")).toHaveCount(1);
});

test("database connected: Second Brain saves, reloads, and archives", async ({ page }) => {
  await signIn(page, "/rooms/second-brain");
  await expect(badge(page)).toContainText("Saved to database");
  await page.getByLabel("Memory", { exact: true }).fill("Water office closes at 4");
  await page.getByLabel("Detail (optional)").fill("call before lunch");
  await page.getByRole("button", { name: "Save memory" }).click();
  await expect(page.getByText("Water office closes at 4")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Water office closes at 4")).toBeVisible();
  await expect(page.getByText("call before lunch")).toBeVisible();

  await page.getByRole("button", { name: "Archive" }).first().click();
  await expect(page.getByText("Water office closes at 4")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Water office closes at 4")).toHaveCount(0);
});

test("shell backup: import goes to the device and the database, export includes both and no credentials", async ({ page }) => {
  await signIn(page, "/settings");
  await expect(badge(page)).toContainText("Saved to database");
  page.on("dialog", (d) => void d.accept());
  await page.locator('input[type="file"]').setInputFiles(FIXTURE);
  await expect(page.locator(".import-msg")).toContainText("saved to the database");
  await expect(page.locator(".import-msg")).toContainText("Credentials were excluded");

  // Imported data is now served from the database.
  await page.goto("/rooms/today");
  await expect(page.getByLabel("Focus")).toHaveValue("Call the water office");

  await page.goto("/settings");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export backup" }).click();
  const file = await download;
  const text = readFileSync((await file.path())!, "utf8");
  const backup = JSON.parse(text);
  expect(backup.format).toBe("utcos-shell-backup");
  expect(backup.keys["utcos-shell:today"]).toContain("Call the water office");
  expect(backup.keys["utcos-shell:goals"]).toContain("Finish Phase 1 foundation");
  expect(text).not.toMatch(/aiKey|coreKey/);
  await expect(page.locator(".import-msg")).toContainText("from the database and this device");
});

test.describe("no database: honest device fallback", () => {
  test("a remote database URL is refused and the label says this device", async ({ page, request }) => {
    await signIn(page, "/", DEVICE_BASE);
    const cookies = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
    const status = await request.get(`${DEVICE_BASE}/api/storage/status`, { headers: { cookie: cookies } });
    const body = await status.json();
    expect(body.mode).toBe("device");
    expect(body.connected).toBe(false);
    expect(body.reason).toMatch(/hosted databases are off/i);
    expect(body.reason).toMatch(/nothing was contacted/i);
    // The refusal never leaks the URL or its password.
    expect(JSON.stringify(body)).not.toMatch(/not-a-real-password|db\.invalid/);

    for (const [method, path] of [["get", "/api/documents/today"], ["get", "/api/memories"]] as const) {
      const res = await request[method](`${DEVICE_BASE}${path}`, { headers: { cookie: cookies } });
      expect(res.status(), path).toBe(503);
      expect((await res.json()).error).toBe("database-not-connected");
    }
  });

  test("Today and Second Brain save on this device and say so", async ({ page }) => {
    await signIn(page, "/rooms/today", DEVICE_BASE);
    await expect(badge(page)).toContainText("Saved on this device");
    await expect(page.locator(".storage-badge-label")).not.toContainText("database");
    await page.getByLabel("Focus").fill("Device-only focus");
    await page.getByRole("button", { name: "Save Today" }).click();
    expect(await deviceStore(page, "today")).toContain("Device-only focus");
    await page.reload();
    await expect(page.getByLabel("Focus")).toHaveValue("Device-only focus");
    await expect(badge(page)).toContainText("Saved on this device");

    await page.goto(`${DEVICE_BASE}/rooms/second-brain`);
    await expect(badge(page)).toContainText("Saved on this device");
    await page.getByLabel("Memory", { exact: true }).fill("Kept on the phone");
    await page.getByRole("button", { name: "Save memory" }).click();
    await expect(page.getByText("Kept on the phone")).toBeVisible();
    // Same shape the UTC.OS shell uses, so a shell backup stays compatible.
    const stored = JSON.parse((await deviceStore(page, "memories"))!);
    expect(stored[0]).toMatchObject({ title: "Kept on the phone", bucket: "inbox", local: true });
    await page.reload();
    await expect(page.getByText("Kept on the phone")).toBeVisible();
    await page.getByRole("button", { name: "Remove" }).click();
    await expect(page.getByText("Kept on the phone")).toHaveCount(0);
  });

  test("backup import and export still work on the device alone", async ({ page }) => {
    await signIn(page, "/settings", DEVICE_BASE);
    await expect(page.locator(".storage-badge")).toContainText("Saved on this device");
    page.on("dialog", (d) => void d.accept());
    await page.locator('input[type="file"]').setInputFiles(FIXTURE);
    await expect(page.locator(".import-msg")).toContainText("Saved on this device only");
    await page.goto(`${DEVICE_BASE}/rooms/today`);
    await expect(page.getByLabel("Focus")).toHaveValue("Call the water office");

    await page.goto(`${DEVICE_BASE}/settings`);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export backup" }).click();
    const backup = JSON.parse(readFileSync((await (await download).path())!, "utf8"));
    expect(backup.keys["utcos-shell:today"]).toContain("Call the water office");
    expect(Object.keys(backup.keys).some((k) => /aiKey|coreKey/.test(k))).toBe(false);
  });
});
