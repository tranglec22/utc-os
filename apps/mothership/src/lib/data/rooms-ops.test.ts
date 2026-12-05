import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { AGENTS } from "../agents.ts";
import { applyMigrations, loadMigrations } from "../db/migrate.ts";
import { copyDeviceCrew, listCrew, seedCrew, updateCrew } from "./crew.ts";
import { DataError } from "./documents.ts";
import { validateCreate, validatePatch } from "./entities.ts";
import { copyDeviceRecords, createRecord, deleteRecord, listRecords, updateRecord } from "./records.ts";
import { DEFAULT_WORKSPACE_ID, inWorkspace, type Runner } from "./tx.ts";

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

test("validation: approvals, skills and watchers reject bad input", () => {
  assert.throws(() => validateCreate("approvals", { summary: " " }), (e: unknown) => (e as DataError).code === "summary-required");
  assert.throws(() => validateCreate("approvals", { summary: "x", subjectType: "wire_money" }), (e: unknown) => (e as DataError).code === "subjectType-invalid");
  assert.throws(() => validateCreate("approvals", { summary: "x", requestedBySlug: "nobody" }), (e: unknown) => (e as DataError).code === "requestedBySlug-invalid");
  // Asking can never include a decision: a status sent on create is dropped.
  assert.equal("status" in validateCreate("approvals", { summary: "x", status: "approved" }), false);
  assert.throws(() => validatePatch("approvals", { reason: "x" }), (e: unknown) => (e as DataError).code === "status-required");
  assert.throws(() => validatePatch("approvals", { status: "pending" }), (e: unknown) => (e as DataError).code === "status-invalid");
  assert.throws(() => validatePatch("approvals", { status: "expired" }), (e: unknown) => (e as DataError).code === "status-invalid");
  assert.throws(() => validateCreate("skills", { name: "" }), (e: unknown) => (e as DataError).code === "name-required");
  assert.throws(() => validateCreate("watchers", { name: "w", kind: "spy_on_ex" }), (e: unknown) => (e as DataError).code === "kind-invalid");
  assert.throws(() => validateCreate("watchers", { name: "w", cadence: "every-second" }), (e: unknown) => (e as DataError).code === "cadence-invalid");
  assert.deepEqual(validatePatch("watchers", { enabled: true, name: "ok" }), { name: "ok" });
  assert.deepEqual(validatePatch("skills", { enabled: true, version: 9, name: "ok" }), { name: "ok" });
});

test("approvals: always pending when created, decided once by the owner, never executed, never deleted", async () => {
  const { db, runner } = await freshDb();
  const a = (await createRecord(runner, WS, OWNER, "approvals", {
    summary: "Send invoice to a client",
    subjectType: "external_message",
    requestedBySlug: "casanova",
    status: "approved", // ignored
    decidedBy: "someone", // ignored
  })) as unknown as Rec;
  assert.equal(a.status, "pending");
  assert.equal(a.decidedBy, null);
  assert.equal(a.decidedAt, null);
  assert.equal(a.requestedBySlug, "casanova");

  // An older client revision cannot decide after someone else did, and a decision cannot be changed.
  const decided = (await updateRecord(runner, WS, OWNER, "approvals", a.id, { status: "approved", reason: "ok" }, a.rev)) as unknown as Rec;
  assert.equal(decided.status, "approved");
  assert.equal(decided.decidedBy, OWNER);
  assert.equal(typeof decided.decidedAt, "string");
  assert.equal(decided.reason, "ok");
  await failsWith(updateRecord(runner, WS, OWNER, "approvals", a.id, { status: "rejected" }, a.rev), "version-conflict", 409);
  await failsWith(updateRecord(runner, WS, OWNER, "approvals", a.id, { status: "rejected" }, "approved"), "version-conflict", 409);
  assert.equal(((await listRecords(runner, WS, "approvals")) as unknown as Rec[])[0].status, "approved");

  // Cancelling is not an approval decision and records nobody as the decider.
  const b = (await createRecord(runner, WS, OWNER, "approvals", { summary: "Spend $50 on ads", subjectType: "spend" })) as unknown as Rec;
  const cancelled = (await updateRecord(runner, WS, OWNER, "approvals", b.id, { status: "cancelled" }, b.rev)) as unknown as Rec;
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.decidedBy, null);

  // Records are kept for the audit trail.
  await failsWith(deleteRecord(runner, WS, OWNER, "approvals", b.id), "not-deletable", 403);

  // Nothing executes: no outbound table is touched, and the audit trail shows only approval decisions.
  assert.deepEqual(await actions(db), ["approval.create", "approval.update", "approval.create", "approval.update"]);
  assert.equal((await db.query("SELECT 1 FROM workflow_runs")).rows.length, 0);
  await db.close();
});

test("approvals: the database itself refuses an app-role insert that starts decided, and a change to a decision", async () => {
  const { db, runner } = await freshDb();
  await failsInTx(runner, "INSERT INTO approvals (workspace_id, subject_type, subject_id, summary, status, decided_by, decided_at) VALUES ($1,'other','1','x','approved','me', now())");
  await failsInTx(runner, "INSERT INTO approvals (workspace_id, subject_type, subject_id, summary, status) VALUES ($1,'other','1','x','expired')");
  const a = (await createRecord(runner, WS, OWNER, "approvals", { summary: "Publish a post" })) as unknown as Rec;
  await updateRecord(runner, WS, OWNER, "approvals", a.id, { status: "rejected" }, a.rev);
  // Even a direct statement cannot reopen or flip a decision.
  await assert.rejects(
    inWorkspace(runner, WS, (tx) => tx.query("UPDATE approvals SET status = 'approved', decided_by = 'x' WHERE id = $1", [a.id])),
    /final/,
  );
  // A decision with nobody recorded is rejected by the table itself (superuser path too).
  await assert.rejects(db.query("INSERT INTO approvals (workspace_id, subject_type, subject_id, summary, status) VALUES ($1,'other','2','y','approved')", [WS]));
  await db.close();
});
async function failsInTx(runner: Runner, sql: string) {
  await assert.rejects(inWorkspace(runner, WS, (tx) => tx.query(sql, [WS])));
}

test("approvals: races give 409 and the first decision wins", async () => {
  const { db, runner } = await freshDb();
  const a = (await createRecord(runner, WS, OWNER, "approvals", { summary: "Deploy the site", subjectType: "deploy" })) as unknown as Rec;
  const results = await Promise.allSettled([
    updateRecord(runner, WS, OWNER, "approvals", a.id, { status: "approved" }, a.rev),
    updateRecord(runner, WS, OWNER, "approvals", a.id, { status: "rejected" }, a.rev),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
  assert.equal((lost.reason as DataError).status, 409);
  await db.close();
});

test("approvals: copy from device imports pending requests only, as pending", async () => {
  const { db, runner } = await freshDb();
  const device = [
    { id: "dev-a", summary: "Pending one", status: "pending" },
    { id: "dev-b", summary: "Decided on phone", status: "approved", decidedBy: "this device" },
    { id: "dev-c", summary: "Forged approval", decidedBy: "owner" },
  ];
  assert.deepEqual(await copyDeviceRecords(runner, WS, OWNER, "approvals", device), { copied: 2, skipped: 1 });
  assert.deepEqual(await copyDeviceRecords(runner, WS, OWNER, "approvals", device), { copied: 0, skipped: 3 });
  const rows = (await listRecords(runner, WS, "approvals")) as unknown as Rec[];
  assert.equal(rows.length, 2);
  assert.ok(rows.every((r) => r.status === "pending" && r.decidedBy === null));
  await db.close();
});

test("skills: saved as drafts that cannot run, versions bump with instructions, names unique", async () => {
  const { db, runner } = await freshDb();
  const s = (await createRecord(runner, WS, OWNER, "skills", { name: "Weekly Recap", description: "d", instructions: "Do the thing" })) as unknown as Rec;
  assert.equal(s.slug, "weekly-recap");
  assert.equal(s.enabled, false);
  assert.equal(s.version, 1);
  assert.equal(s.instructions, "Do the thing");
  await failsWith(createRecord(runner, WS, OWNER, "skills", { name: "weekly recap" }), "name-taken", 409);
  const edited = (await updateRecord(runner, WS, OWNER, "skills", s.id, { instructions: "Better" }, s.rev)) as unknown as Rec;
  assert.equal(edited.version, 2);
  assert.equal(edited.instructions, "Better");
  const renamed = (await updateRecord(runner, WS, OWNER, "skills", s.id, { description: "new" }, edited.rev)) as unknown as Rec;
  assert.equal(renamed.version, 2, "only instructions bump the version");
  await failsWith(updateRecord(runner, WS, OWNER, "skills", s.id, { enabled: true }, renamed.rev), "nothing-to-change");
  await failsWith(updateRecord(runner, WS, OWNER, "skills", s.id, { description: "stale" }, s.rev), "version-conflict", 409);
  await deleteRecord(runner, WS, OWNER, "skills", s.id);
  assert.deepEqual(await actions(db), ["skill.create", "skill.update", "skill.update", "skill.delete"]);
  assert.deepEqual(await copyDeviceRecords(runner, WS, OWNER, "skills", [{ id: "s1", name: "From phone", instructions: "x" }]), { copied: 1, skipped: 0 });
  assert.deepEqual(await copyDeviceRecords(runner, WS, OWNER, "skills", [{ id: "s1", name: "From phone", instructions: "x" }]), { copied: 0, skipped: 1 });
  await db.close();
});

test("watchers: a list only. They are never switched on and the database refuses to say otherwise", async () => {
  const { db, runner } = await freshDb();
  const w = (await createRecord(runner, WS, OWNER, "watchers", { name: "Domain renewal", kind: "subscription_renewal", cadence: "weekly", target: "example.com", enabled: true })) as unknown as Rec;
  assert.equal(w.enabled, false);
  assert.equal(w.lastRunAt, null);
  assert.equal(w.kind, "subscription_renewal");
  const edited = (await updateRecord(runner, WS, OWNER, "watchers", w.id, { cadence: "daily", notes: "n" }, w.rev)) as unknown as Rec;
  assert.equal(edited.cadence, "daily");
  await failsWith(updateRecord(runner, WS, OWNER, "watchers", w.id, { enabled: true, kind: "custom" }, edited.rev), "nothing-to-change");
  await failsWith(updateRecord(runner, WS, OWNER, "watchers", w.id, { name: "x" }, w.rev), "version-conflict", 409);
  // The table itself says a watcher can't be on without a recorded run.
  await assert.rejects(db.query("UPDATE watchers SET enabled = true WHERE id = $1", [w.id]));
  await deleteRecord(runner, WS, OWNER, "watchers", w.id);
  assert.deepEqual(await actions(db), ["watcher.create", "watcher.update", "watcher.delete"]);
  assert.deepEqual(await copyDeviceRecords(runner, WS, OWNER, "watchers", [{ id: "w1", name: "A", kind: "file_sync" }]), { copied: 1, skipped: 0 });
  assert.deepEqual(await copyDeviceRecords(runner, WS, OWNER, "watchers", [{ id: "w1", name: "A", kind: "file_sync" }]), { copied: 0, skipped: 1 });
  await db.close();
});

test("crew: seeding is explicit and repeatable, everyone starts offline, names come from the roster", async () => {
  const { db, runner } = await freshDb();
  assert.equal((await listCrew(runner, WS)).length, 0);
  assert.deepEqual(await seedCrew(runner, WS, OWNER), { added: AGENTS.length, existing: 0 });
  assert.deepEqual(await seedCrew(runner, WS, OWNER), { added: 0, existing: AGENTS.length });
  const crew = await listCrew(runner, WS);
  assert.equal(crew.length, 16);
  assert.ok(crew.every((c) => c.status === "offline"), "nobody is available or busy");
  const kara = crew.find((c) => c.slug === "kara")!;
  assert.equal(kara.name, "Kara");
  assert.equal(kara.roleTitle, "Chief of Staff");
  assert.equal(kara.kind, "core");
  await failsWith(seedCrew(runner, WS, OWNER, ["not-an-agent"]), "unknown-agent", 400);
  assert.deepEqual((await actions(db)).filter((a) => a !== "agent.seed"), []);
  await db.close();
});

test("crew: edit state and note, 409 on races, available and busy are refused, with an audit row", async () => {
  const { db, runner } = await freshDb();
  await seedCrew(runner, WS, OWNER, ["jarvis"]);
  const j = (await listCrew(runner, WS))[0];
  const paused = await updateCrew(runner, WS, OWNER, "jarvis", { status: "paused", summary: "On hold until a runtime exists" }, j.rev);
  assert.equal(paused.status, "paused");
  assert.equal(paused.summary, "On hold until a runtime exists");
  assert.notEqual(paused.rev, j.rev);
  await failsWith(updateCrew(runner, WS, OWNER, "jarvis", { summary: "stale" }, j.rev), "version-conflict", 409);
  await failsWith(updateCrew(runner, WS, OWNER, "jarvis", { status: "available" }, paused.rev), "status-not-allowed", 400);
  await failsWith(updateCrew(runner, WS, OWNER, "jarvis", { status: "busy" }, paused.rev), "status-not-allowed", 400);
  await failsWith(updateCrew(runner, WS, OWNER, "jarvis", {}, paused.rev), "nothing-to-change", 400);
  await failsWith(updateCrew(runner, WS, OWNER, "jarvis", { summary: "x" }, undefined), "rev-required", 400);
  await failsWith(updateCrew(runner, WS, OWNER, "nobody", { summary: "x" }, "1"), "unknown-agent", 404);
  await failsWith(updateCrew(runner, WS, OWNER, "kara", { summary: "x" }, "1"), "not-in-database", 404);
  const dump = JSON.stringify((await db.query("SELECT details FROM audit_records WHERE action = 'agent.update'")).rows);
  assert.ok(!dump.includes("runtime exists"), "the note text is not copied into the audit trail");
  assert.deepEqual(await actions(db), ["agent.seed", "agent.update"]);
  await db.close();
});

test("crew: copy from device is validated first, repeatable, and never marks anyone available", async () => {
  const { db, runner } = await freshDb();
  const items = [{ slug: "hermes", status: "retired", summary: "from phone" }, { slug: "vega" }];
  assert.deepEqual(await copyDeviceCrew(runner, WS, OWNER, items), { copied: 2, skipped: 0 });
  assert.deepEqual(await copyDeviceCrew(runner, WS, OWNER, items), { copied: 0, skipped: 2 });
  const crew = await listCrew(runner, WS);
  assert.equal(crew.find((c) => c.slug === "hermes")?.status, "retired");
  assert.equal(crew.find((c) => c.slug === "vega")?.status, "offline");
  await failsWith(copyDeviceCrew(runner, WS, OWNER, [{ slug: "forge" }, { slug: "forge", status: "available" }]), "status-not-allowed");
  assert.equal((await listCrew(runner, WS)).length, 2, "one bad item and nothing is copied");
  await failsWith(copyDeviceCrew(runner, WS, OWNER, [{ slug: "nobody" }]), "unknown-agent");
  await db.close();
});

test("workspace scope: another workspace sees none of the crew, approvals, skills or watchers", async () => {
  const { db, runner } = await freshDb();
  const { rows } = await db.query<{ id: string }>("INSERT INTO workspaces (slug, name) VALUES ('other', 'Other') RETURNING id");
  const other = rows[0].id;
  await seedCrew(runner, WS, OWNER);
  const a = (await createRecord(runner, WS, OWNER, "approvals", { summary: "mine" })) as unknown as Rec;
  await createRecord(runner, WS, OWNER, "skills", { name: "mine" });
  await createRecord(runner, WS, OWNER, "watchers", { name: "mine" });
  assert.equal((await listCrew(runner, other)).length, 0);
  for (const e of ["approvals", "skills", "watchers"] as const) assert.equal((await listRecords(runner, other, e)).length, 0);
  await failsWith(updateRecord(runner, other, OWNER, "approvals", a.id, { status: "approved" }, a.rev), "not-found");
  await failsWith(updateCrew(runner, other, OWNER, "kara", { summary: "x" }, "1"), "not-in-database");
  assert.equal(((await listRecords(runner, WS, "approvals")) as unknown as Rec[])[0].status, "pending");
  await db.close();
});

test("audit rows keep field names and enum values, never the text that was written", async () => {
  const { db, runner } = await freshDb();
  await createRecord(runner, WS, OWNER, "approvals", { summary: "Wire money to Bob", detail: "account 99887766" });
  await createRecord(runner, WS, OWNER, "skills", { name: "Secret recipe", instructions: "use the hidden sauce" });
  await createRecord(runner, WS, OWNER, "watchers", { name: "Ex tracker", target: "ex@example.com" });
  const dump = JSON.stringify((await db.query("SELECT * FROM audit_records")).rows);
  for (const secret of ["Bob", "99887766", "Secret recipe", "hidden sauce", "Ex tracker", "ex@example.com"]) {
    assert.ok(!dump.includes(secret), `audit must not contain "${secret}"`);
  }
  assert.ok(dump.includes("approval.create") && dump.includes("skill.create") && dump.includes("watcher.create"));
  await db.close();
});

test("migration 0012 is safe on a database with older approvals and skills", async () => {
  const db = new PGlite();
  const all = loadMigrations();
  await applyMigrations(db, all.filter((m) => m.id < "0012"));
  await db.query("INSERT INTO skills (workspace_id, slug, name) VALUES ($1, 'old-skill', 'Old skill')", [WS]);
  await db.query("INSERT INTO approvals (workspace_id, subject_type, subject_id, summary) VALUES ($1, 'estimate', '1', 'older request')", [WS]);
  await applyMigrations(db, all);
  const runner = db as unknown as Runner;
  const skills = (await listRecords(runner, WS, "skills")) as unknown as Rec[];
  assert.equal(skills[0].name, "Old skill");
  assert.equal(skills[0].enabled, false);
  const approvals = (await listRecords(runner, WS, "approvals")) as unknown as Rec[];
  assert.equal(approvals[0].status, "pending");
  assert.equal((await applyMigrations(db, all)).applied.length, 0);
  await db.close();
});
