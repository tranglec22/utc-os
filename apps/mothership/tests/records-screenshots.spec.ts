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
  ["agent-board", "Agent Board"],
  ["mission-control", "Mission Control"],
  ["inbox", "Universal Inbox"],
  ["workflows", "Workflow Orchestrator"],
  ["files", "File Management"],
] as const;

test.beforeAll(() => mkdirSync(outDir, { recursive: true }));

test("new record rooms fit phone, Fold closed and Fold open, with honest labels", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "/");
  const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  const post = (entity: string, data: unknown) => page.request.post(`/api/records/${entity}`, { headers: { cookie }, data });
  await post("tasks", { title: "Send the roof quote", assigneeSlug: "ledger", priority: 1 });
  await post("tasks", { title: "Review the lease clause", assigneeSlug: "statute", status: "in_progress" });
  await post("tasks", { title: "Update the site photos", assigneeSlug: "muse", status: "done" });
  await post("missions", { title: "Launch the new site", objective: "Public and checked by Friday", status: "active", leadAgentSlug: "jarvis" });
  await post("missions", { title: "Spring estimate push", status: "planned" });
  await post("inbox", { title: "Estimate request", text: "Roof leak at 4 Main St" });
  await post("inbox", { title: "Question about the permit", text: "Which office issues it?" });
  await post("workflows", { name: "Weekly review", steps: ["Collect notes", "Summarize", "Send to Cody"] });
  await post("files", { name: "estimate-draft.pdf", mimeType: "application/pdf", sizeBytes: 482113, storageProvider: "local-device" });
  await post("files", { name: "County permit rules", storageProvider: "other", externalRef: "https://example.org/permits" });

  for (const [name, w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    for (const [slug, title] of ROOMS) {
      await page.goto(`/rooms/${slug}`);
      await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
      await expect(page.locator(".storage-badge")).toContainText("Saved to database");
      await expect(page.getByText("Loading…")).toHaveCount(0);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(500);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${slug} ${name} has no horizontal overflow`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${outDir}/room-${slug}-${name}.png`, fullPage: true });
    }
  }
});

test("device fallback look on the phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, "/rooms/agent-board", DEVICE_BASE);
  await page.getByLabel("New task").fill("Kept on this phone");
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByText("Kept on this phone")).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${outDir}/room-agent-board-device-phone-375x800.png`, fullPage: true });
});
