import { test, expect, type Page } from "@playwright/test";
import { DEVICE_BASE, signIn } from "./helpers";

const badge = (page: Page) => page.locator(".storage-badge");
const device = (page: Page, key: string) => page.evaluate((k) => window.localStorage.getItem(`utcos-mothership:${k}`), key);
const cookieHeader = async (page: Page) => (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");

test.describe("record API is owner-only and same-origin", () => {
  test("no session: 401 on every record route", async ({ request }) => {
    for (const entity of ["tasks", "missions", "inbox", "workflows", "files"]) {
      expect((await request.get(`/api/records/${entity}`, { maxRedirects: 0 })).status(), entity).toBe(401);
      expect((await request.post(`/api/records/${entity}`, { data: { title: "x" } })).status(), entity).toBe(401);
    }
    expect((await request.patch("/api/records/tasks/00000000-0000-4000-8000-000000000000", { data: {} })).status()).toBe(401);
    expect((await request.delete("/api/records/tasks/00000000-0000-4000-8000-000000000000")).status()).toBe(401);
    expect((await request.post("/api/records/tasks/copy", { data: { items: [] } })).status()).toBe(401);
  });

  test("signed in: cross-site writes 403, unknown data sets 404, bad input 400, forged fields ignored", async ({ page, request }) => {
    await signIn(page);
    const cookie = await cookieHeader(page);
    const evil = { cookie, origin: "https://evil.example" };
    expect((await request.post("/api/records/tasks", { headers: evil, data: { title: "forged" } })).status()).toBe(403);
    expect((await request.patch("/api/records/tasks/00000000-0000-4000-8000-000000000000", { headers: evil, data: {} })).status()).toBe(403);
    expect((await request.delete("/api/records/tasks/00000000-0000-4000-8000-000000000000", { headers: evil })).status()).toBe(403);
    expect((await request.post("/api/records/tasks/copy", { headers: evil, data: { items: [] } })).status()).toBe(403);
    expect((await request.get("/api/records/users", { headers: { cookie } })).status()).toBe(404);
    expect((await request.get("/api/records/audit_records", { headers: { cookie } })).status()).toBe(404);
    expect((await request.post("/api/records/tasks", { headers: { cookie }, data: { title: "" } })).status()).toBe(400);
    expect((await request.post("/api/records/files", { headers: { cookie }, data: { name: "x", storageProvider: "google-drive" } })).status()).toBe(400);

    const ok = await request.post("/api/records/tasks", {
      headers: { cookie },
      data: { title: "api-created", workspace_id: "00000000-0000-4000-8000-0000000000aa", id: "forged" },
    });
    expect(ok.status()).toBe(201);
    const item = (await ok.json()).item;
    expect(item.id).not.toBe("forged");
    const noRev = await request.patch(`/api/records/tasks/${item.id}`, { headers: { cookie }, data: { changes: { status: "done" } } });
    expect(noRev.status()).toBe(400);
  });
});

test("Agent Board: add, move, persists in the database and not on the device", async ({ page }) => {
  await signIn(page, "/rooms/agent-board");
  await expect(badge(page)).toContainText("Saved to database");
  await page.getByLabel("New task").fill("Quote the roof job");
  await page.getByLabel("Assign to").selectOption("ledger");
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByText("Quote the roof job")).toBeVisible();
  await expect(page.getByText("Ledger · priority 3")).toBeVisible();
  await page.getByLabel("Move “Quote the roof job”").selectOption("done");
  await expect(page.locator('[data-status="done"]').getByText("Quote the roof job")).toBeVisible();
  expect(await device(page, "board-tasks")).toBeNull();
  await page.reload();
  await expect(page.locator('[data-status="done"]').getByText("Quote the roof job")).toBeVisible();
});

test("Agent Board: a race is a 409, the screen says so and reloads the real state", async ({ page, browser }) => {
  await signIn(page, "/rooms/agent-board");
  await page.getByLabel("New task").fill("Race me");
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByText("Race me")).toBeVisible();

  // A second browser changes the same task first.
  const other = await browser.newContext();
  const page2 = await other.newPage();
  await signIn(page2, "/rooms/agent-board");
  await page2.getByLabel("Move “Race me”").selectOption("blocked");
  await expect(page2.locator('[data-status="blocked"]').getByText("Race me")).toBeVisible();
  await other.close();

  // The first screen still thinks it is "To do". Its change is refused instead of overwriting.
  await page.getByLabel("Move “Race me”").selectOption("done");
  await expect(page.locator(".import-msg.err")).toContainText("changed somewhere else");
  await expect(page.locator('[data-status="blocked"]').getByText("Race me")).toBeVisible();
  await expect(page.locator('[data-status="done"]').getByText("Race me")).toHaveCount(0);
});

test("Agent Board: tasks saved on the device are flagged and copied only on request, once", async ({ page }) => {
  await signIn(page, "/rooms/agent-board");
  await page.evaluate(() => {
    window.localStorage.setItem(
      "utcos-mothership:board-tasks",
      JSON.stringify([{ id: "dev-abc", title: "Phone-made task", detail: "", status: "in_progress", priority: 1, assigneeSlug: "kara", createdAt: new Date().toISOString(), rev: "device" }]),
    );
  });
  await page.reload();
  await expect(page.getByText("1 item is saved on this device")).toBeVisible();
  await expect(page.getByText("Phone-made task")).toHaveCount(0);
  await page.getByRole("button", { name: /Copy this device’s tasks/ }).click();
  await expect(page.getByText("Copied 1 to the database")).toBeVisible();
  await expect(page.locator('[data-status="in_progress"]').getByText("Phone-made task")).toBeVisible();
  expect(await device(page, "board-tasks")).toContain("Phone-made task");
  await page.getByRole("button", { name: /Copy this device’s tasks/ }).click();
  await expect(page.getByText("1 skipped (already there)")).toBeVisible();
  await expect(page.getByText("Phone-made task")).toHaveCount(1);
});

test("Mission Control: add, set status, delete", async ({ page }) => {
  const mission = `Launch the site ${Date.now()}`;
  await signIn(page, "/rooms/mission-control");
  await expect(badge(page)).toContainText("Saved to database");
  await page.getByLabel("New mission").fill(mission);
  await page.getByLabel("Objective (optional)").fill("Public by Friday");
  await page.getByLabel("Lead").selectOption("jarvis");
  await page.getByRole("button", { name: "Add mission" }).click();
  const row = page.locator("li", { hasText: mission });
  await expect(row).toBeVisible();
  await expect(row.getByText("Lead: Jarvis")).toBeVisible();
  await page.getByLabel(`Status of “${mission}”`).selectOption("active");
  await page.reload();
  await expect(page.getByLabel(`Status of “${mission}”`)).toHaveValue("active");
  page.once("dialog", (d) => void d.accept());
  await row.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText(mission)).toHaveCount(0);
});

test("Inbox: capture, review, never claims Bastion reviewed it", async ({ page }) => {
  const title = `Estimate request ${Date.now()}`;
  await signIn(page, "/rooms/inbox");
  await expect(badge(page)).toContainText("Saved to database");
  await page.getByLabel("Capture", { exact: true }).fill(title);
  await page.getByLabel("Details (optional)").fill("Roof leak, 4 Main St");
  await page.getByRole("button", { name: "Add to inbox" }).click();
  const row = page.locator("li", { hasText: title });
  await expect(row).toBeVisible();
  await expect(row.getByText("Bastion review: not connected")).toBeVisible();
  await row.getByRole("button", { name: "Mark processed" }).click();
  await expect(row).toHaveCount(0); // moved out of "To review"
  await page.reload();
  await page.getByRole("button", { name: "Show handled" }).click();
  const handled = page.locator("li", { hasText: title });
  await expect(handled).toBeVisible();
  await handled.getByRole("button", { name: "Reopen" }).click();
  await expect(page.locator("li", { hasText: title }).getByRole("button", { name: "Mark processed" })).toBeVisible();
});

test("Workflows: drafts only, they say they cannot run, and steps can be edited", async ({ page }) => {
  const wf = `Weekly review ${Date.now()}`;
  await signIn(page, "/rooms/workflows");
  await expect(badge(page)).toContainText("Saved to database");
  await page.getByLabel("Workflow name").fill(wf);
  await page.getByLabel("Steps (one per line)").fill("Collect notes\nSummarize");
  await page.getByRole("button", { name: "Save draft" }).click();
  const wfRow = page.locator("li", { hasText: wf }).first();
  await expect(wfRow.getByText("Draft · version 1 · cannot run yet")).toBeVisible();
  await expect(page.getByText("No runs. Nothing can run a workflow yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^run|start|enable/i })).toHaveCount(0);
  await wfRow.getByRole("button", { name: "Edit steps" }).click();
  await page.getByLabel(`Steps for ${wf}`).fill("Collect notes\nSummarize\nSend to Cody");
  await page.getByRole("button", { name: "Save steps" }).click();
  await expect(page.locator("li", { hasText: wf }).first().getByText("Draft · version 2 · cannot run yet")).toBeVisible();
  await expect(page.getByText("Send to Cody").first()).toBeVisible();
  // A second draft with the same name is refused, not silently merged.
  await page.getByLabel("Workflow name").fill(wf);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.locator(".import-msg.err")).toContainText("already exists");
});

test("Files: indexes details only, links must be https, Drive is not offered", async ({ page }) => {
  await signIn(page, "/rooms/files");
  await expect(badge(page)).toContainText("Saved to database");
  await expect(page.getByText(/Google Drive is not connected/)).toBeVisible();
  await page.getByLabel("Pick a file to add to the index").setInputFiles({ name: "estimate.pdf", mimeType: "application/pdf", buffer: Buffer.from("not stored anywhere") });
  await expect(page.getByText("estimate.pdf")).toBeVisible();
  await expect(page.getByText(/On a device · application\/pdf · 19 B/)).toBeVisible();
  await page.getByLabel("Link name").fill("Survey");
  await page.getByLabel("https:// address").fill("http://insecure.test/x");
  await page.getByRole("button", { name: "Add link" }).click();
  await expect(page.locator(".import-msg.err")).toContainText("https://");
  await page.getByLabel("https:// address").fill("https://example.org/survey.pdf");
  await page.getByRole("button", { name: "Add link" }).click();
  await expect(page.getByRole("link", { name: "https://example.org/survey.pdf" })).toHaveAttribute("rel", /noopener/);
  await page.getByRole("button", { name: "Mark public-safe" }).first().click();
  await page.reload();
  await expect(page.getByText("estimate.pdf")).toBeVisible();
});

test.describe("no database: every new room works on the device and says so", () => {
  test("Agent Board, Mission Control, Inbox, Workflows and Files", async ({ page }) => {
    await signIn(page, "/rooms/agent-board", DEVICE_BASE);
    await expect(badge(page)).toContainText("Saved on this device");
    await page.getByLabel("New task").fill("Device task");
    await page.getByRole("button", { name: "Add task" }).click();
    await page.getByLabel("Move “Device task”").selectOption("in_progress");
    expect(await device(page, "board-tasks")).toContain("Device task");
    await page.reload();
    await expect(page.locator('[data-status="in_progress"]').getByText("Device task")).toBeVisible();

    await page.goto(`${DEVICE_BASE}/rooms/mission-control`);
    await expect(badge(page)).toContainText("Saved on this device");
    await page.getByLabel("New mission").fill("Device mission");
    await page.getByRole("button", { name: "Add mission" }).click();
    await expect(page.getByText("Device mission")).toBeVisible();
    expect(await device(page, "missions")).toContain("Device mission");

    await page.goto(`${DEVICE_BASE}/rooms/inbox`);
    await page.getByLabel("Capture", { exact: true }).fill("Device note");
    await page.getByRole("button", { name: "Add to inbox" }).click();
    await page.getByRole("button", { name: "Mark processed" }).click();
    await expect(page.getByRole("heading", { name: "Handled · 1" })).toBeVisible();

    await page.goto(`${DEVICE_BASE}/rooms/workflows`);
    await page.getByLabel("Workflow name").fill("Device flow");
    await page.getByLabel("Steps (one per line)").fill("a\nb");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft · version 1 · cannot run yet")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Device flow")).toBeVisible();

    await page.goto(`${DEVICE_BASE}/rooms/files`);
    await expect(badge(page)).toContainText("Saved on this device");
    await page.getByLabel("Link name").fill("Notes link");
    await page.getByLabel("https:// address").fill("https://example.org/notes");
    await page.getByRole("button", { name: "Add link" }).click();
    await expect(page.getByText("Notes link")).toBeVisible();

    // The API on this server is unavailable, honestly.
    const cookie = await cookieHeader(page);
    const res = await page.request.get(`${DEVICE_BASE}/api/records/tasks`, { headers: { cookie } });
    expect(res.status()).toBe(503);
  });
});
