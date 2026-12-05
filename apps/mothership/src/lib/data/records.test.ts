import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { applyMigrations } from "../db/migrate.ts";
import { DataError } from "./documents.ts";
import { ENTITIES, validateCreate, validatePatch, type Entity } from "./entities.ts";
import { copyDeviceRecords, createRecord, deleteRecord, listRecords, updateRecord } from "./records.ts";
import { DEFAULT_WORKSPACE_ID, type Runner } from "./tx.ts";

const WS = DEFAULT_WORKSPACE_ID;
const OWNER = "owner@mothership.test";

async function freshDb() {
  const db = new PGlite();
  await applyMigrations(db);
  return { db, runner: db as unknown as Runner };
}
async function failsWith(promise: Promise<unknown>, code: string, status?: number) {
  await assert.rejects(promise, (e: unknown) => e instanceof DataError && e.code === code && (status === undefined || e.status === status));
}
async function actions(db: PGlite): Promise<string[]> {
  const { rows } = await db.query<{ action: string }>("SELECT action FROM audit_records ORDER BY created_at, id");
  return rows.map((r) => r.action);
}
type Rec = Record<string, unknown> & { id: string; rev: string };
const first = async (runner: Runner, entity: Entity) => (await listRecords(runner, WS, entity))[0] as unknown as Rec;

test("validation: every room rejects bad input with a clear code", () => {
  assert.throws(() => validateCreate("tasks", { title: "  " }), (e: unknown) => (e as DataError).code === "title-required");
  assert.throws(() => validateCreate("tasks", { title: "x", status: "weird" }), (e: unknown) => (e as DataError).code === "status-invalid");
  assert.throws(() => validateCreate("tasks", { title: "x", priority: 9 }), (e: unknown) => (e as DataError).code === "priority-invalid");
  assert.throws(() => validateCreate("tasks", { title: "x", assigneeSlug: "nobody" }), (e: unknown) => (e as DataError).code === "assigneeSlug-invalid");
  assert.throws(() => validateCreate("missions", { title: "x", status: "done-ish" }), (e: unknown) => (e as DataError).code === "status-invalid");
  assert.throws(() => validateCreate("files", { name: "a", storageProvider: "google-drive" }), (e: unknown) => (e as DataError).code === "storageProvider-invalid");
  assert.throws(() => validateCreate("files", { name: "a", storageProvider: "other", externalRef: "http://insecure.test/x" }), (e: unknown) => (e as DataError).code === "externalRef-invalid");
  assert.throws(() => validateCreate("files", { name: "a", storageProvider: "other", externalRef: "javascript:alert(1)" }), (e: unknown) => (e as DataError).code === "externalRef-invalid");
  assert.throws(() => validateCreate("workflows", { name: "w", steps: "not a list" }), (e: unknown) => (e as DataError).code === "steps-invalid");
  assert.throws(() => validatePatch("tasks", {}), (e: unknown) => (e as DataError).code === "nothing-to-change");
  // Unknown fields (a forged workspace or id) are ignored, never passed on.
  assert.deepEqual(validatePatch("tasks", { status: "done", workspace_id: "x", id: "y" }), { status: "done" });
  assert.deepEqual(validatePatch("inbox", { status: "processed", bastion_state: "approved" }), { status: "processed" });
});

test("tasks: create, update, status moves, completed_at, delete, with an audit row for each write", async () => {
  const { db, runner } = await freshDb();
  const t = await createRecord(runner, WS, OWNER, "tasks", { title: "Draft the estimate", assigneeSlug: "ledger", priority: 2 });
  assert.equal((t as { status: string }).status, "todo");
  assert.equal((t as { assigneeSlug: string }).assigneeSlug, "ledger");

  const moved = (await updateRecord(runner, WS, OWNER, "tasks", t.id, { status: "done" }, t.rev)) as unknown as Rec;
  assert.equal(moved.status, "done");
  assert.notEqual(moved.rev, t.rev);
  const { rows } = await db.query<{ completed_at: Date | null; workspace_id: string }>("SELECT completed_at, workspace_id FROM tasks WHERE id = $1", [t.id]);
  assert.ok(rows[0].completed_at, "done sets completed_at");
  assert.equal(rows[0].workspace_id, WS);

  const reopened = (await updateRecord(runner, WS, OWNER, "tasks", t.id, { status: "in_progress" }, moved.rev)) as unknown as Rec;
  const { rows: again } = await db.query<{ completed_at: Date | null }>("SELECT completed_at FROM tasks WHERE id = $1", [t.id]);
  assert.equal(again[0].completed_at, null, "reopening clears completed_at");

  await deleteRecord(runner, WS, OWNER, "tasks", t.id);
  assert.equal((await listRecords(runner, WS, "tasks")).length, 0);
  await failsWith(deleteRecord(runner, WS, OWNER, "tasks", t.id), "not-found", 404);
  assert.deepEqual(await actions(db), ["task.create", "task.update", "task.update", "task.delete"]);
  void reopened;
  await db.close();
});

test("races: updating with a stale rev is a 409 and changes nothing", async () => {
  const { db, runner } = await freshDb();
  const t = await createRecord(runner, WS, OWNER, "missions", { title: "Launch", objective: "ship" });
  const a = (await updateRecord(runner, WS, OWNER, "missions", t.id, { status: "active" }, t.rev)) as unknown as Rec;
  await failsWith(updateRecord(runner, WS, OWNER, "missions", t.id, { status: "blocked" }, t.rev), "version-conflict", 409);
  assert.equal((await first(runner, "missions")).status, "active");
  await failsWith(updateRecord(runner, WS, OWNER, "missions", t.id, { status: "blocked" }, undefined), "rev-required", 400);
  await updateRecord(runner, WS, OWNER, "missions", t.id, { status: "blocked" }, a.rev);
  await failsWith(updateRecord(runner, WS, OWNER, "missions", "00000000-0000-4000-8000-0000000000ff", { status: "done" }, "1"), "not-found", 404);
  await failsWith(updateRecord(runner, WS, OWNER, "missions", "not-a-uuid", { status: "done" }, "1"), "bad-id", 400);
  assert.deepEqual(await actions(db), ["mission.create", "mission.update", "mission.update"], "refused writes leave no audit row");
  await db.close();
});

test("inbox: capture and review use the legacy table, and Bastion review is never faked", async () => {
  const { db, runner } = await freshDb();
  const item = (await createRecord(runner, WS, OWNER, "inbox", { title: "Estimate request", text: "Roof leak at 4 Main St" })) as unknown as Rec;
  assert.equal(item.status, "pending");
  assert.equal(item.text, "Roof leak at 4 Main St");

  const done = (await updateRecord(runner, WS, OWNER, "inbox", item.id, { status: "processed", notes: "Called back" }, item.rev)) as unknown as Rec;
  assert.equal(done.status, "processed");
  const { rows } = await db.query<{ bastion_state: string; processed_at: Date | null; source_type: string; workspace_id: string }>(
    "SELECT bastion_state, processed_at, source_type, workspace_id FROM ingestion_inbox WHERE id = $1",
    [item.id],
  );
  assert.equal(rows[0].bastion_state, "unreviewed", "nothing in the app marks a Bastion review");
  assert.ok(rows[0].processed_at);
  assert.equal(rows[0].source_type, "manual");
  assert.equal(rows[0].workspace_id, WS);
  // A decision made from a stale view is refused.
  await failsWith(updateRecord(runner, WS, OWNER, "inbox", item.id, { status: "rejected" }, item.rev), "version-conflict", 409);
  const reopened = (await updateRecord(runner, WS, OWNER, "inbox", item.id, { status: "pending" }, done.rev)) as unknown as Rec;
  assert.equal(reopened.status, "pending");
  const { rows: r2 } = await db.query<{ processed_at: Date | null }>("SELECT processed_at FROM ingestion_inbox WHERE id = $1", [item.id]);
  assert.equal(r2[0].processed_at, null);
  await db.close();
});

test("workflows: saved as drafts that cannot run, versions bump when steps change", async () => {
  const { db, runner } = await freshDb();
  const w = (await createRecord(runner, WS, OWNER, "workflows", { name: "Weekly review", steps: ["Collect notes", " ", "Summarize"] })) as unknown as Rec;
  assert.deepEqual(w.steps, ["Collect notes", "Summarize"]);
  assert.equal(w.enabled, false);
  assert.equal(w.slug, "weekly-review");
  const edited = (await updateRecord(runner, WS, OWNER, "workflows", w.id, { steps: ["One"] }, w.rev)) as unknown as Rec;
  assert.equal(edited.version, 2);
  assert.deepEqual(edited.steps, ["One"]);
  await failsWith(createRecord(runner, WS, OWNER, "workflows", { name: "Weekly review" }), "name-taken", 409);
  // Nothing in the app can enable a workflow or start a run.
  await failsWith(updateRecord(runner, WS, OWNER, "workflows", w.id, { enabled: true }, edited.rev), "nothing-to-change");
  assert.equal((await db.query("SELECT 1 FROM workflow_runs")).rows.length, 0);
  await db.close();
});

test("files: a registry of names and links, Drive is not connected, no file bytes are stored", async () => {
  const { db, runner } = await freshDb();
  const a = (await createRecord(runner, WS, OWNER, "files", { name: "estimate.pdf", mimeType: "application/pdf", sizeBytes: 12345, storageProvider: "local-device" })) as unknown as Rec;
  assert.equal(a.externalRef, null);
  assert.equal(a.sizeBytes, 12345);
  const b = (await createRecord(runner, WS, OWNER, "files", { name: "Survey", storageProvider: "other", externalRef: "https://example.org/survey.pdf" })) as unknown as Rec;
  assert.equal(b.externalRef, "https://example.org/survey.pdf");
  await updateRecord(runner, WS, OWNER, "files", a.id, { sensitivity: "public-safe" }, a.rev);
  assert.equal((await db.query("SELECT 1 FROM files WHERE sensitivity = 'public-safe'")).rows.length, 1);
  const cols = await db.query<{ column_name: string }>("SELECT column_name FROM information_schema.columns WHERE table_name = 'files'");
  assert.ok(!cols.rows.some((c) => /content|blob|bytes_data|data$/.test(c.column_name)), "no column can hold file contents");
  await db.close();
});

test("workspace scope: another workspace sees none of it, and cannot touch it by id", async () => {
  const { db, runner } = await freshDb();
  const { rows } = await db.query<{ id: string }>("INSERT INTO workspaces (slug, name) VALUES ('other', 'Other') RETURNING id");
  const other = rows[0].id;
  const t = await createRecord(runner, WS, OWNER, "tasks", { title: "private" });
  for (const entity of ENTITIES) assert.equal((await listRecords(runner, other, entity)).length, 0);
  await failsWith(updateRecord(runner, other, OWNER, "tasks", t.id, { status: "done" }, t.rev), "not-found", 404);
  await failsWith(deleteRecord(runner, other, OWNER, "tasks", t.id), "not-found", 404);
  assert.equal((await listRecords(runner, WS, "tasks")).length, 1);
  await db.close();
});

test("copy from device: repeatable, validated first, and device-only fields are not trusted", async () => {
  const { db, runner } = await freshDb();
  const device = [
    { id: "dev-1", title: "From phone", status: "in_progress", priority: 1, workspace_id: "forged", rev: "x" },
    { id: "dev-2", title: "Second" },
  ];
  assert.deepEqual(await copyDeviceRecords(runner, WS, OWNER, "tasks", device), { copied: 2, skipped: 0 });
  assert.deepEqual(await copyDeviceRecords(runner, WS, OWNER, "tasks", device), { copied: 0, skipped: 2 });
  const tasks = (await listRecords(runner, WS, "tasks")) as unknown as Rec[];
  assert.equal(tasks.length, 2);
  assert.equal(tasks.find((t) => t.title === "From phone")?.status, "in_progress");
  const { rows } = await db.query<{ workspace_id: string }>("SELECT workspace_id FROM tasks");
  assert.ok(rows.every((r) => r.workspace_id === WS));

  await failsWith(copyDeviceRecords(runner, WS, OWNER, "tasks", [{ id: "ok", title: "fine" }, { id: "bad", title: "" }]), "title-required");
  assert.equal((await listRecords(runner, WS, "tasks")).length, 2, "one bad item and nothing is copied");
  await failsWith(copyDeviceRecords(runner, WS, OWNER, "tasks", [{ title: "no id" }]), "id-required");
  await failsWith(copyDeviceRecords(runner, WS, OWNER, "tasks", "nope"), "bad-items");

  // The inbox keeps its device id in the existing source_ref column.
  assert.deepEqual(await copyDeviceRecords(runner, WS, OWNER, "inbox", [{ id: "i1", title: "Note", text: "hello" }]), { copied: 1, skipped: 0 });
  assert.deepEqual(await copyDeviceRecords(runner, WS, OWNER, "inbox", [{ id: "i1", title: "Note", text: "hello" }]), { copied: 0, skipped: 1 });
  assert.deepEqual(await copyDeviceRecords(runner, WS, OWNER, "workflows", [{ id: "w1", name: "Draft", steps: ["a"] }]), { copied: 1, skipped: 0 });
  assert.deepEqual(await copyDeviceRecords(runner, WS, OWNER, "workflows", [{ id: "w1", name: "Draft", steps: ["a"] }]), { copied: 0, skipped: 1 });
  assert.equal((await actions(db)).filter((a) => a.endsWith(".device_copy")).length, 6);
  await db.close();
});

test("audit rows keep field names and enum values, never the text that was written", async () => {
  const { db, runner } = await freshDb();
  await createRecord(runner, WS, OWNER, "tasks", { title: "Secret plan alpha", detail: "bring the gate code 4242" });
  await createRecord(runner, WS, OWNER, "inbox", { title: "Private note", text: "my diagnosis is confidential" });
  await createRecord(runner, WS, OWNER, "files", { name: "taxes-2026.pdf", storageProvider: "local-device" });
  const dump = JSON.stringify((await db.query("SELECT * FROM audit_records")).rows);
  for (const secret of ["Secret plan alpha", "4242", "Private note", "diagnosis", "taxes-2026"]) {
    assert.ok(!dump.includes(secret), `audit must not contain "${secret}"`);
  }
  assert.ok(dump.includes("task.create") && dump.includes("inbox.create") && dump.includes("file.create"));
  await db.close();
});

test("migration 0011 is safe to run on a database that already has rows", async () => {
  const db = new PGlite();
  const { loadMigrations } = await import("../db/migrate.ts");
  const all = loadMigrations();
  await applyMigrations(db, all.filter((m) => m.id < "0011"));
  await db.query("INSERT INTO tasks (workspace_id, title) VALUES ($1, 'older task')", [WS]);
  await db.query("INSERT INTO files (workspace_id, name, storage_provider) VALUES ($1, 'old.txt', 'local-device')", [WS]);
  await applyMigrations(db, all);
  const runner = db as unknown as Runner;
  const tasks = (await listRecords(runner, WS, "tasks")) as unknown as Rec[];
  assert.equal(tasks[0].title, "older task");
  assert.equal(tasks[0].assigneeSlug, null);
  assert.equal((await listRecords(runner, WS, "files")).length, 1);
  await db.close();
});
