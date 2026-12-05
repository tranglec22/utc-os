import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { DEVICE_BASE, signIn } from "./helpers";

const outDir = process.env.SCREEN_DIR ?? "/workspace/utc-os-v2-notes/screens/v2";
const SIZES = [
  ["phone-375x800", 375, 800],
  ["fold-closed-344x882", 344, 882],
  ["fold-open-768x900", 768, 900],
] as const;
const ROOMS = [
  ["bot-city", "Bot City"],
  ["approvals", "Action Center"],
  ["skills", "Skills Engine"],
  ["watchers", "Watchers & Autopilot"],
] as const;

test.beforeAll(() => mkdirSync(outDir, { recursive: true }));

async function shot(page: import("@playwright/test").Page, slug: string, name: string, path: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${slug} ${name} has no horizontal overflow`).toBeLessThanOrEqual(0);
  await page.screenshot({ path, fullPage: true });
}

test("Bot City before the crew is added shows the honest banner", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "/rooms/bot-city");
  await expect(page.locator(".storage-badge")).toContainText("Saved to database");
  const seed = page.getByRole("button", { name: "Add the crew to the database" });
  if (await seed.isVisible()) {
    await expect(page.getByText("not in the database yet")).toBeVisible();
    await shot(page, "bot-city", "unseeded", `${outDir}/room-bot-city-not-in-database-phone-375x800.png`);
  }
});

test("the four rooms fit phone, Fold closed and Fold open, with honest labels", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "/rooms/bot-city");
  const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  const post = (url: string, data: unknown) => page.request.post(url, { headers: { cookie }, data });
  await post("/api/crew/seed", {});
  const crew = (await (await page.request.get("/api/crew", { headers: { cookie } })).json()).items as { slug: string; rev: string }[];
  const rev = (s: string) => crew.find((c) => c.slug === s)!.rev;
  await page.request.patch("/api/crew/hermes", { headers: { cookie }, data: { changes: { status: "paused", summary: "On hold until an agent runtime exists." }, expectedRev: rev("hermes") } });
  await page.request.patch("/api/crew/prime", { headers: { cookie }, data: { changes: { status: "retired" }, expectedRev: rev("prime") } });
  const a1 = await (await post("/api/records/approvals", { summary: "Send the roof quote to a client", subjectType: "external_message", requestedBySlug: "casanova", detail: "Quote is for 4 Main St, $4,200." })).json();
  await post("/api/records/approvals", { summary: "Publish the new site", subjectType: "publish", requestedBySlug: "jarvis" });
  const a3 = await (await post("/api/records/approvals", { summary: "Renew the domain", subjectType: "spend" })).json();
  await page.request.patch(`/api/records/approvals/${a1.item.id}`, { headers: { cookie }, data: { changes: { status: "approved", reason: "Looks right" }, expectedRev: a1.item.rev } });
  await page.request.patch(`/api/records/approvals/${a3.item.id}`, { headers: { cookie }, data: { changes: { status: "rejected" }, expectedRev: a3.item.rev } });
  await post("/api/records/skills", { name: "Weekly recap", description: "Summarize the week", instructions: "Collect the notes.\nList three wins.\nList one blocker." });
  await post("/api/records/skills", { name: "Estimate checklist", instructions: "Check scope, materials and permits." });
  await post("/api/records/watchers", { name: "Domain renewal", kind: "subscription_renewal", cadence: "weekly", target: "example.com" });
  await post("/api/records/watchers", { name: "Site is up", kind: "system_failure", cadence: "hourly" });
  await post("/api/records/watchers", { name: "New song release", kind: "music_release", cadence: "on_change" });

  for (const [name, w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    for (const [slug, title] of ROOMS) {
      await page.goto(slug === "bot-city" ? "/rooms/bot-city?agent=jarvis" : `/rooms/${slug}`);
      await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
      await expect(page.locator(".storage-badge")).toContainText("Saved to database");
      await expect(page.getByText("Loading…")).toHaveCount(0);
      await shot(page, slug, name, `${outDir}/room-${slug}-${name}.png`);
      // The page scrolls inside the shell, so also capture the lower half where the lists are.
      const scrolled = await page.evaluate(() => {
        const el = [...document.querySelectorAll<HTMLElement>("*")].find((e) => {
          const o = getComputedStyle(e).overflowY;
          return (o === "auto" || o === "scroll") && e.scrollHeight > e.clientHeight + 40;
        });
        if (!el) return false;
        el.scrollTop = el.scrollHeight;
        return true;
      });
      if (scrolled) {
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${outDir}/room-${slug}-${name}-lower.png` });
      }
    }
  }
});

test("device fallback look on the phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "/rooms/approvals", DEVICE_BASE);
  await page.getByLabel("What needs approval?").fill("Send the invoice");
  await page.getByRole("button", { name: "Add request" }).click();
  await page.locator("li", { hasText: "Send the invoice" }).getByRole("button", { name: "Approve" }).click();
  await expect(page.locator("li", { hasText: "Send the invoice" })).toContainText("By this device");
  await shot(page, "approvals", "device", `${outDir}/room-approvals-device-phone-375x800.png`);
  await page.goto(`${DEVICE_BASE}/rooms/watchers`);
  await page.getByLabel("What to watch").fill("Phone watch");
  await page.getByRole("button", { name: "Add to watch list" }).click();
  await expect(page.getByText("Phone watch")).toBeVisible();
  await shot(page, "watchers", "device", `${outDir}/room-watchers-device-phone-375x800.png`);
});
