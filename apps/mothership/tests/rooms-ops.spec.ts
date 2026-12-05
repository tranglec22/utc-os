import { test, expect, type Page } from "@playwright/test";
import { DEVICE_BASE, signIn } from "./helpers";

const badge = (page: Page) => page.locator(".storage-badge");
const device = (page: Page, key: string) => page.evaluate((k) => window.localStorage.getItem(`utcos-mothership:${k}`), key);
const cookieHeader = async (page: Page) => (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
const NIL = "00000000-0000-4000-8000-000000000000";
const unique = (label: string) => `${label} ${Date.now()}`;

test.describe("crew and the new record rooms are owner-only and same-origin", () => {
  test("no session: 401 everywhere", async ({ request }) => {
    for (const entity of ["approvals", "skills", "watchers"]) {
      expect((await request.get(`/api/records/${entity}`, { maxRedirects: 0 })).status(), entity).toBe(401);
      expect((await request.post(`/api/records/${entity}`, { data: { name: "x", summary: "x" } })).status(), entity).toBe(401);
    }
    expect((await request.get("/api/crew", { maxRedirects: 0 })).status()).toBe(401);
    expect((await request.post("/api/crew/seed", { data: {} })).status()).toBe(401);
    expect((await request.post("/api/crew/copy", { data: { items: [] } })).status()).toBe(401);
    expect((await request.patch("/api/crew/kara", { data: {} })).status()).toBe(401);
  });

  test("signed in: cross-site writes 403, approvals cannot start decided or be deleted, crew cannot be made available", async ({ page, request }) => {
    await signIn(page);
    const cookie = await cookieHeader(page);
    const evil = { cookie, origin: "https://evil.example" };
    expect((await request.post("/api/records/approvals", { headers: evil, data: { summary: "forged" } })).status()).toBe(403);
    expect((await request.post("/api/records/skills", { headers: evil, data: { name: "forged" } })).status()).toBe(403);
    expect((await request.post("/api/records/watchers", { headers: evil, data: { name: "forged" } })).status()).toBe(403);
    expect((await request.patch(`/api/records/approvals/${NIL}`, { headers: evil, data: { changes: { status: "approved" }, expectedRev: "pending" } })).status()).toBe(403);
    expect((await request.post("/api/crew/seed", { headers: evil, data: {} })).status()).toBe(403);
    expect((await request.patch("/api/crew/kara", { headers: evil, data: {} })).status()).toBe(403);
    expect((await request.post("/api/crew/copy", { headers: evil, data: { items: [] } })).status()).toBe(403);

    // Asking is never approving: a forged status and decider on create are ignored.
    const made = await request.post("/api/records/approvals", {
      headers: { cookie },
      data: { summary: unique("Forged approval"), status: "approved", decidedBy: "me", decidedAt: "2026-01-01T00:00:00Z" },
    });
    expect(made.status()).toBe(201);
    const item = (await made.json()).item;
    expect(item.status).toBe("pending");
    expect(item.decidedBy).toBeNull();
    const pendingRev = await request.patch(`/api/records/approvals/${item.id}`, { headers: { cookie }, data: { changes: { status: "pending" }, expectedRev: item.rev } });
    expect(pendingRev.status()).toBe(400);
    expect((await request.delete(`/api/records/approvals/${item.id}`, { headers: { cookie } })).status()).toBe(403);

    // A watcher can't be turned on, a skill can't be enabled.
    const w = await request.post("/api/records/watchers", { headers: { cookie }, data: { name: unique("Forged watcher"), enabled: true, lastRunAt: "2026-01-01T00:00:00Z" } });
    expect((await w.json()).item.enabled).toBe(false);
    const wid = (await w.json()).item;
    const flip = await request.patch(`/api/records/watchers/${wid.id}`, { headers: { cookie }, data: { changes: { enabled: true }, expectedRev: wid.rev } });
    expect(flip.status()).toBe(400);
    const sk = await request.post("/api/records/skills", { headers: { cookie }, data: { name: unique("Forged skill"), enabled: true } });
    expect((await sk.json()).item.enabled).toBe(false);

    await request.post("/api/crew/seed", { headers: { cookie }, data: {} });
    const crew = (await (await request.get("/api/crew", { headers: { cookie } })).json()).items;
    const kara = crew.find((c: { slug: string }) => c.slug === "kara");
    expect(crew.every((c: { status: string }) => ["offline", "paused", "retired"].includes(c.status))).toBe(true);
    const busy = await request.patch("/api/crew/kara", { headers: { cookie }, data: { changes: { status: "available" }, expectedRev: kara.rev } });
    expect(busy.status()).toBe(400);
    const stale = await request.patch("/api/crew/kara", { headers: { cookie }, data: { changes: { summary: "x" }, expectedRev: "1" } });
    expect(stale.status()).toBe(409);
  });
});

test("Action Center: add a request, approve it by hand, it is final, and nothing is sent", async ({ page }) => {
  await signIn(page, "/rooms/approvals");
  await expect(badge(page)).toContainText("Saved to database");
  await expect(page.getByTestId("approvals-safety")).toContainText("Nothing is sent, published, bought or deployed");
  const summary = unique("Send quote to a client");
  await page.getByLabel("What needs approval?").fill(summary);
  await page.getByLabel("Kind").selectOption("external_message");
  await page.getByLabel("On behalf of").selectOption("casanova");
  await page.getByRole("button", { name: "Add request" }).click();
  const row = page.locator("li", { hasText: summary });
  await expect(row).toContainText("Waiting for you");
  await expect(row).toContainText("asked by Casanova");
  await row.getByRole("button", { name: "Approve" }).click();
  await expect(row).toContainText("Approved");
  await expect(row).toContainText("owner@mothership.test");
  await expect(row.getByRole("button", { name: "Approve" })).toHaveCount(0);
  expect(await device(page, "approval-requests")).toBeNull();
  await page.reload();
  const again = page.locator("li", { hasText: summary });
  await expect(again).toContainText("Approved");
  await expect(again.getByRole("button", { name: "Reject" })).toHaveCount(0);
});

test("Action Center: a race is a 409 and the first decision stands", async ({ page, browser }) => {
  await signIn(page, "/rooms/approvals");
  const summary = unique("Race approval");
  await page.getByLabel("What needs approval?").fill(summary);
  await page.getByRole("button", { name: "Add request" }).click();
  const row = page.locator("li", { hasText: summary });
  await expect(row).toContainText("Waiting for you");

  const other = await browser.newContext();
  const page2 = await other.newPage();
  await signIn(page2, "/rooms/approvals");
  await page2.locator("li", { hasText: summary }).getByRole("button", { name: "Reject" }).click();
  await expect(page2.locator("li", { hasText: summary })).toContainText("Rejected");
  await other.close();

  await row.getByRole("button", { name: "Approve" }).click();
  await expect(page.locator(".import-msg.err")).toContainText("changed somewhere else");
  await expect(page.locator("li", { hasText: summary })).toContainText("Rejected");
});

test("Skills: a draft that can't run, with no run or enable controls", async ({ page }) => {
  await signIn(page, "/rooms/skills");
  await expect(badge(page)).toContainText("Saved to database");
  const name = unique("Weekly recap");
  await page.getByLabel("Skill name").fill(name);
  await page.getByLabel("Instructions", { exact: true }).fill("Collect the notes and list three wins.");
  await page.getByRole("button", { name: "Save draft" }).click();
  const row = page.locator("li", { hasText: name });
  await expect(row).toContainText("Draft · version 1 · cannot run yet");
  await row.getByRole("button", { name: "Edit instructions" }).click();
  await page.getByLabel(`Instructions for ${name}`).fill("Collect the notes and list five wins.");
  await page.getByRole("button", { name: "Save instructions" }).click();
  await expect(row).toContainText("version 2");
  await expect(page.getByText("The skills engine is not built. Nothing here runs.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^(run|enable|start)/i })).toHaveCount(0);
  await page.getByLabel("Skill name").fill(name);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.locator(".import-msg.err")).toContainText("already exists");
  expect(await device(page, "skill-drafts")).toBeNull();
});

test("Watchers: a list that says plainly nothing is running", async ({ page }) => {
  await signIn(page, "/rooms/watchers");
  await expect(badge(page)).toContainText("Saved to database");
  await expect(page.getByTestId("watchers-status")).toContainText("Not running");
  const name = unique("Domain renewal");
  await page.getByLabel("What to watch").fill(name);
  await page.getByLabel("Kind").selectOption("subscription_renewal");
  await page.getByLabel("How often").selectOption("weekly");
  await page.getByRole("button", { name: "Add to watch list" }).click();
  const row = page.locator("li", { hasText: name });
  await expect(row).toContainText("Subscription renewal · every week");
  await expect(row).toContainText("Not running — no background worker exists");
  await expect(row).toContainText("Last check: never");
  await expect(page.getByRole("switch")).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  page.once("dialog", (d) => void d.accept());
  await row.getByRole("button", { name: "Remove" }).click();
  await expect(page.locator("li", { hasText: name })).toHaveCount(0);
});

test("Bot City: edit a state and note, available and busy are not offered, saved to the database", async ({ page }) => {
  await signIn(page, "/rooms/bot-city?agent=jarvis");
  await expect(badge(page)).toContainText("Saved to database");
  const seed = page.getByRole("button", { name: "Add the crew to the database" });
  if (await seed.isVisible()) await seed.click();
  await expect(seed).toHaveCount(0);
  await expect(page.locator('[data-agent="jarvis"]')).toHaveAttribute("data-focus", "true");
  await expect(page.locator("li.crew-card")).toHaveCount(16);
  await expect(page.getByText("AI connection: none. Not connected.").first()).toBeVisible();
  await page.getByRole("button", { name: "Edit Hermes" }).click();
  const options = await page.getByLabel("State for Hermes").locator("option").allTextContents();
  expect(options).toEqual(["offline", "paused", "retired"]);
  await page.getByLabel("State for Hermes").selectOption("paused");
  const note = unique("Waiting on a runtime");
  await page.getByLabel("Note for Hermes").fill(note);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const card = page.locator('[data-agent="hermes"]');
  await expect(card).toContainText("paused");
  await expect(card).toContainText(note);
  expect(await device(page, "agent-offices")).toBeNull();
  await page.reload();
  await expect(page.locator('[data-agent="hermes"]')).toContainText(note);
});

test.describe("without a database the rooms say so and keep things on this device", () => {
  test("Action Center on the device: pending note, decisions are only notes, copy is not offered", async ({ page }) => {
    await signIn(page, "/rooms/approvals", DEVICE_BASE);
    await expect(badge(page)).toContainText("Saved on this device");
    await expect(page.getByTestId("approvals-safety")).toContainText("notes on this device, not authorization");
    await page.getByLabel("What needs approval?").fill("Spend on ads");
    await page.getByRole("button", { name: "Add request" }).click();
    const row = page.locator("li", { hasText: "Spend on ads" });
    await expect(row).toContainText("Waiting for you");
    await row.getByRole("button", { name: "Approve" }).click();
    await expect(row).toContainText("Approved");
    await expect(row).toContainText("By this device");
    await expect(page.getByRole("button", { name: /Copy this device/ })).toHaveCount(0);
    expect(await device(page, "approval-requests")).toContain("Spend on ads");
  });

  test("Skills, Watchers and Bot City keep to the device and label it", async ({ page }) => {
    await signIn(page, "/rooms/skills", DEVICE_BASE);
    await expect(badge(page)).toContainText("Saved on this device");
    await page.getByLabel("Skill name").fill("Phone skill");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft · version 1 · cannot run yet")).toBeVisible();
    expect(await device(page, "skill-drafts")).toContain("Phone skill");

    await page.goto(`${DEVICE_BASE}/rooms/watchers`);
    await expect(badge(page)).toContainText("Saved on this device");
    await page.getByLabel("What to watch").fill("Phone watch");
    await page.getByRole("button", { name: "Add to watch list" }).click();
    await expect(page.locator("li", { hasText: "Phone watch" })).toContainText("Not running — no background worker exists");
    expect(await device(page, "watch-list")).toContain("Phone watch");

    await page.goto(`${DEVICE_BASE}/rooms/bot-city`);
    await expect(badge(page)).toContainText("Saved on this device");
    await expect(page.getByRole("button", { name: "Add the crew to the database" })).toHaveCount(0);
    await page.getByRole("button", { name: "Edit Vega" }).click();
    await page.getByLabel("State for Vega").selectOption("retired");
    await page.getByLabel("Note for Vega").fill("Kept on this phone");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator('[data-agent="vega"]')).toContainText("retired");
    expect(await device(page, "agent-offices")).toContain("Kept on this phone");
  });
});

test("copy from device: skills and watchers saved on the device are flagged and copied only on request, once", async ({ page }) => {
  // Put device records in the browser while the database is connected, as a phone that was offline earlier would have.
  await signIn(page, "/");
  const skillName = unique("Offline skill");
  const watchName = unique("Offline watch");
  const approvalName = unique("Offline approval");
  await page.evaluate(
    ({ skillName, watchName, approvalName }) => {
      const now = new Date().toISOString();
      const put = (k: string, v: unknown) => window.localStorage.setItem(`utcos-mothership:${k}`, JSON.stringify(v));
      put("skill-drafts", [{ id: "dev-s1", name: skillName, description: "", instructions: "x", createdAt: now, slug: "x", version: 1, enabled: false, rev: "device" }]);
      put("watch-list", [{ id: "dev-w1", name: watchName, kind: "file_sync", target: "", cadence: "daily", notes: "", enabled: true, lastRunAt: null, createdAt: now, rev: "device" }]);
      put("approval-requests", [
        { id: "dev-a1", summary: approvalName, subjectType: "other", detail: "", requestedBySlug: null, status: "pending", createdAt: now, rev: "device" },
        { id: "dev-a2", summary: `${approvalName} decided`, subjectType: "other", detail: "", requestedBySlug: null, status: "approved", decidedBy: "this device", createdAt: now, rev: "device" },
      ]);
      put("agent-offices", { hermes: { status: "retired", summary: "device note" }, muse: { status: "paused", summary: "" } });
    },
    { skillName, watchName, approvalName },
  );

  await page.goto("/rooms/skills");
  await expect(page.getByText("1 item is saved on this device")).toBeVisible();
  await expect(page.locator("li", { hasText: skillName })).toHaveCount(0);
  await page.getByRole("button", { name: /Copy this device’s skill drafts/ }).click();
  await expect(page.locator("li", { hasText: skillName })).toContainText("cannot run yet");
  await expect(page.locator(".storage-badge-note")).toContainText("The copies on this device were left in place");
  await page.getByRole("button", { name: /Copy this device’s skill drafts/ }).click();
  await expect(page.locator(".storage-badge-note")).toContainText("Copied 0");
  await expect(page.locator("li", { hasText: skillName })).toHaveCount(1);

  await page.goto("/rooms/watchers");
  await page.getByRole("button", { name: /Copy this device’s watch list/ }).click();
  const w = page.locator("li", { hasText: watchName });
  await expect(w).toContainText("Not running — no background worker exists");
  await expect(w).toHaveCount(1);

  await page.goto("/rooms/approvals");
  await page.getByRole("button", { name: /Copy this device’s pending requests/ }).click();
  await expect(page.locator(".storage-badge-note")).toContainText("Copied 1");
  await expect(page.locator(".storage-badge-note")).toContainText("skipped");
  await expect(page.locator("li", { hasText: approvalName }).first()).toContainText("Waiting for you");
  await expect(page.locator("li", { hasText: `${approvalName} decided` })).toHaveCount(0);

  await page.goto("/rooms/bot-city");
  await page.getByRole("button", { name: /Copy this device’s crew states/ }).click();
  await expect(page.locator(".storage-badge-note")).toContainText("Copied");
  // Copying may add or skip depending on whether the crew was already added. Either way the device state is left alone.
  expect(await device(page, "agent-offices")).toContain("device note");
});

test("the four rooms are real rooms, not placeholders", async ({ page }) => {
  await signIn(page, "/");
  for (const [slug, heading] of [
    ["bot-city", "Bot City"],
    ["approvals", "Action Center"],
    ["skills", "Skills Engine"],
    ["watchers", "Watchers & Autopilot"],
  ] as const) {
    await page.goto(`/rooms/${slug}`);
    await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
    await expect(page.locator(".room-page .not-built")).toHaveCount(0);
  }
});
