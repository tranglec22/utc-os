import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { applyMigrations, loadMigrations } from "../db/migrate.ts";
import { readManifestText, manifestConfigured } from "../server/manifest.ts";
import { localParts } from "../release/core.ts";
import { copyDeviceRelease, decideBatch, deleteItem, getRelease, importRelease, runOp, updateItem } from "./release.ts";
import { DataError } from "./errors.ts";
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
const sample = (n: number, ready = true) =>
  JSON.stringify(
    Array.from({ length: n }, (_, i) => ({
      "track#": i + 1,
      title: `Sample Track ${String(i + 1).padStart(2, "0")} (sample)`,
      description: "Sample description",
      visibility: "private",
      "file path": `/private/sample/track-${i + 1}.mp4`,
      ready,
    })),
  );

async function queue(runner: Runner, n = 8, ready = true) {
  await importRelease(runner, WS, OWNER, sample(n, ready), undefined, "paste");
  const snap = await getRelease(runner, WS);
  return runOp(runner, WS, OWNER, { op: "schedule", expectedRev: snap.rev, startDate: "2026-12-12" });
}

test("import and schedule: 32 sample tracks land every 2 days at 6 PM, the last on February 12, 2027, in 8 batches of 4", async () => {
  const { db, runner } = await freshDb();
  const imported = await importRelease(runner, WS, OWNER, sample(32), undefined, "paste");
  assert.equal(imported.created, 32);
  assert.ok(imported.items.every((i) => i.videoTitle === i.trackTitle), "default title is exactly the track title");
  assert.ok(imported.items.every((i) => i.treatment === "visualizer" && i.visibility === "private" && i.scheduledAt === null));
  assert.ok(imported.items.every((i) => !i.fileLabel.includes("/")), "no folder path is kept");
  assert.equal(imported.batches.length, 0);

  const scheduled = await runOp(runner, WS, OWNER, { op: "schedule", expectedRev: imported.rev, startDate: "2026-12-12" });
  const items = [...scheduled.items].sort((a, b) => a.position - b.position);
  assert.equal(items[0].scheduledAt, "2026-12-12T23:00:00.000Z");
  assert.equal(localParts(items[31].scheduledAt!).date, "2027-02-12");
  assert.equal(scheduled.batches.length, 8);
  assert.ok(scheduled.batches.every((b) => b.status === "waiting"));
  assert.deepEqual(items.map((i) => i.batchNo).slice(0, 5), [1, 1, 1, 1, 2]);
  assert.deepEqual(await actions(db), ["release.import", "release.schedule"]);
  await db.close();
});

test("the database refuses what the app never does: public, an uploaded state, folder paths, a snippet that isn't a Short", async () => {
  const { db } = await freshDb();
  const ins = (extra: string, vals: unknown[] = []) =>
    db.query(`INSERT INTO release_items (workspace_id, track_title, video_title, position${extra ? ", " + extra.split("=")[0] : ""}) VALUES ($1,'t','t',1${extra ? ", " + extra.split("=")[1] : ""})`, [WS, ...vals]);
  await assert.rejects(ins("visibility='public'"), /check/i);
  await assert.rejects(ins("file_label='/home/me/song.mp4'"), /check/i);
  await assert.rejects(ins("treatment='snippet'"), /check/i, "a snippet must go to Shorts");
  await assert.rejects(ins("clip_seconds=5"), /check/i);
  await assert.rejects(db.query("INSERT INTO release_batches (workspace_id, batch_no, status) VALUES ($1, 1, 'uploaded')", [WS]), /check/i);
  await assert.rejects(db.query("INSERT INTO release_batches (workspace_id, batch_no, status) VALUES ($1, 1, 'approved')", [WS]), /check/i, "a decision needs a person and a time");
  await db.close();
});

test("batches: approving records the owner and time, is final, and a second decision is a 409", async () => {
  const { db, runner } = await freshDb();
  const snap = await queue(runner);
  const [b1, b2] = snap.batches;
  assert.equal(b1.status, "waiting");
  const done = await decideBatch(runner, WS, OWNER, b1.id, "approved", b1.rev);
  assert.equal(done.batch.status, "approved");
  assert.equal(done.batch.decidedBy, OWNER);
  assert.ok(done.batch.decidedAt);
  await failsWith(decideBatch(runner, WS, OWNER, b1.id, "rejected", "waiting"), "version-conflict", 409);
  await failsWith(decideBatch(runner, WS, OWNER, b1.id, "approved", "waiting"), "version-conflict", 409);
  await failsWith(decideBatch(runner, WS, OWNER, b2.id, "pending" as never, "waiting"), "decision-invalid", 400);
  await failsWith(decideBatch(runner, WS, OWNER, b2.id, "rejected", undefined), "rev-required", 400);
  const still = await getRelease(runner, WS);
  assert.equal(still.batches[0].status, "approved");
  assert.equal(still.batches[1].status, "waiting");
  // Nothing was uploaded: no uploaded state exists and the audit trail holds only the plan and the decision.
  assert.deepEqual(await actions(db), ["release.import", "release.schedule", "release.batch_decide"]);
  // The database itself refuses to reopen a decision, even by a direct statement as the app role.
  await assert.rejects(inWorkspace(runner, WS, (tx) => tx.query("UPDATE release_batches SET status = 'rejected' WHERE id = $1", [b1.id])), /final/);
  await assert.rejects(inWorkspace(runner, WS, (tx) => tx.query("DELETE FROM release_batches WHERE id = $1", [b1.id])), /final/);
  await db.close();
});

test("batches: a race has one winner, and a batch with videos that are not ready can't be approved", async () => {
  const { db, runner } = await freshDb();
  const snap = await queue(runner);
  const b = snap.batches[0];
  const results = await Promise.allSettled([
    decideBatch(runner, WS, OWNER, b.id, "approved", b.rev),
    decideBatch(runner, WS, OWNER, b.id, "rejected", b.rev),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason as DataError).status, 409);

  const { db: db2, runner: r2 } = await freshDb();
  const notReady = await queue(r2, 4, false);
  await failsWith(decideBatch(r2, WS, OWNER, notReady.batches[0].id, "approved", "waiting"), "batch-not-ready", 409);
  // Rejecting is always allowed, and the trigger is a second guard for approving.
  await assert.rejects(inWorkspace(r2, WS, (tx) => tx.query("UPDATE release_batches SET status = 'approved', decided_by = 'x', decided_at = now() WHERE id = $1", [notReady.batches[0].id])), /not ready/);
  const rejected = await decideBatch(r2, WS, OWNER, notReady.batches[0].id, "rejected", "waiting");
  assert.equal(rejected.batch.status, "rejected");
  await db.close();
  await db2.close();
});

test("a decided batch locks its videos in the database, and the rest of the queue stays editable", async () => {
  const { db, runner } = await freshDb();
  const snap = await queue(runner);
  await decideBatch(runner, WS, OWNER, snap.batches[0].id, "approved", "waiting");
  const now = await getRelease(runner, WS);
  const locked = now.items.find((i) => i.batchNo === 1)!;
  const open = now.items.find((i) => i.batchNo === 2)!;
  await failsWith(updateItem(runner, WS, OWNER, locked.id, { description: "x" }, locked.rev), "locked", 409);
  await failsWith(deleteItem(runner, WS, OWNER, locked.id), "locked", 409);
  await assert.rejects(inWorkspace(runner, WS, (tx) => tx.query("UPDATE release_items SET description = 'sneaky' WHERE id = $1", [locked.id])), /locked/);
  await assert.rejects(inWorkspace(runner, WS, (tx) => tx.query("DELETE FROM release_items WHERE id = $1", [locked.id])), /locked/);
  const edited = await updateItem(runner, WS, OWNER, open.id, { description: "fine", visibility: "unlisted" }, open.rev);
  assert.equal(edited.item.visibility, "unlisted");
  // A rebuild leaves the approved batch alone and numbers the rest after it.
  const rebuilt = await runOp(runner, WS, OWNER, { op: "schedule", expectedRev: edited.rev, startDate: "2027-01-10" });
  assert.equal(rebuilt.batches[0].status, "approved");
  assert.equal(rebuilt.items.find((i) => i.id === locked.id)!.scheduledAt, locked.scheduledAt);
  assert.equal(rebuilt.batches.length, 2);
  await db.close();
});

test("races on the queue: a stale list rev or a stale item rev is a 409 and changes nothing", async () => {
  const { db, runner } = await freshDb();
  const snap = await queue(runner);
  const item = snap.items[0];
  const edited = await updateItem(runner, WS, OWNER, item.id, { description: "first" }, item.rev);
  await failsWith(updateItem(runner, WS, OWNER, item.id, { description: "second" }, item.rev), "version-conflict", 409);
  await failsWith(runOp(runner, WS, OWNER, { op: "shift", days: 1, expectedRev: snap.rev }), "version-conflict", 409);
  await failsWith(runOp(runner, WS, OWNER, { op: "shift", days: 1 }), "rev-required", 400);
  await failsWith(runOp(runner, WS, OWNER, { op: "launch", expectedRev: edited.rev }), "op-invalid", 400);
  const ok = await runOp(runner, WS, OWNER, { op: "shift", days: 1, expectedRev: edited.rev });
  const moved = ok.items.find((i) => i.id === item.id)!;
  assert.equal(localParts(moved.scheduledAt!).date, "2026-12-13");
  assert.equal(moved.description, "first");
  await db.close();
});

test("move, skip, treatment, template and delete write audit rows that never hold titles, paths or text", async () => {
  const { db, runner } = await freshDb();
  let snap = await queue(runner);
  const [a, b] = [...snap.items].sort((x, y) => x.position - y.position);
  snap = await runOp(runner, WS, OWNER, { op: "move", id: a.id, direction: "down", expectedRev: snap.rev });
  assert.equal(snap.items.find((i) => i.id === a.id)!.scheduledAt, b.scheduledAt);
  snap = await runOp(runner, WS, OWNER, { op: "skip", id: b.id, skipped: true, expectedRev: snap.rev });
  assert.equal(snap.items.find((i) => i.id === b.id)!.batchNo, null);
  const t = await runOp(runner, WS, OWNER, { op: "treatment", ids: [a.id], treatment: "snippet", clipSeconds: 25, expectedRev: snap.rev });
  assert.equal(t.changed, 1);
  assert.equal(t.items.find((i) => i.id === a.id)!.destination, "youtube_shorts");
  snap = await runOp(runner, WS, OWNER, { op: "template", template: "<Track Title> – Lil Wiz-Nap", expectedRev: t.rev });
  assert.ok(snap.items.every((i) => i.videoTitle.endsWith(" – Lil Wiz-Nap")));
  const gone = snap.items[snap.items.length - 1];
  snap = await deleteItem(runner, WS, OWNER, gone.id);
  assert.equal(snap.items.length, 7);
  const dump = JSON.stringify((await db.query("SELECT * FROM audit_records")).rows);
  for (const secret of ["Sample Track", "track-1.mp4", "/private", "Lil Wiz-Nap", "Sample description"]) {
    assert.ok(!dump.includes(secret), `audit must not contain "${secret}"`);
  }
  assert.ok(["release.move", "release.skip", "release.treatment", "release.template", "release.item_delete"].every((a) => dump.includes(a)));
  await db.close();
});

test("import is repeatable: a second import adds only new tracks and refreshes ready", async () => {
  const { db, runner } = await freshDb();
  const first = await importRelease(runner, WS, OWNER, sample(4, false), undefined, "paste");
  assert.equal(first.items.filter((i) => i.ready).length, 0);
  const second = await importRelease(runner, WS, OWNER, sample(6, true), "<Track Title> – Lil Wiz-Nap", "paste");
  assert.equal(second.created, 2);
  assert.equal(second.updated, 4);
  assert.equal(second.items.length, 6);
  assert.ok(second.items.every((i) => i.ready));
  // The template applies to new tracks only: existing titles are never rewritten by an import.
  assert.equal(second.items.filter((i) => i.videoTitle.endsWith("Lil Wiz-Nap")).length, 2);
  await failsWith(importRelease(runner, WS, OWNER, JSON.stringify([{ title: "ok" }, { title: "bad", visibility: "public" }]), undefined, "paste"), "visibility-not-allowed", 400);
  assert.equal((await getRelease(runner, WS)).items.length, 6, "one bad row imports nothing");
  await db.close();
});

test("copy from device: validated first, repeatable, schedule and decisions are not imported", async () => {
  const { db, runner } = await freshDb();
  const device = [
    { id: "dev-1", trackNo: 1, trackTitle: "Sample One (sample)", videoTitle: "Sample One (sample)", titleCustom: false, description: "", visibility: "private", treatment: "snippet", clipSeconds: 20, fileLabel: "one.mp4", ready: true, scheduledAt: "2026-12-12T23:00:00.000Z", batchNo: 1 },
    { id: "dev-2", trackNo: 2, trackTitle: "Sample Two (sample)", videoTitle: "My own title", titleCustom: true, description: "", visibility: "unlisted", treatment: "full", fileLabel: "/x/two.mp4", ready: false },
  ];
  const a = await copyDeviceRelease(runner, WS, OWNER, device);
  assert.equal(a.created, 2);
  assert.ok(a.items.every((i) => i.scheduledAt === null && i.batchNo === null), "dates are rebuilt here, not copied");
  assert.equal(a.batches.length, 0);
  assert.equal(a.items.find((i) => i.trackNo === 2)!.videoTitle, "My own title");
  assert.equal(a.items.find((i) => i.trackNo === 2)!.fileLabel, "two.mp4");
  const b = await copyDeviceRelease(runner, WS, OWNER, device);
  assert.equal(b.created, 0);
  assert.equal(b.items.length, 2);
  await failsWith(copyDeviceRelease(runner, WS, OWNER, [{ id: "dev-9", trackTitle: "x", visibility: "public" }]), "visibility-not-allowed");
  await failsWith(copyDeviceRelease(runner, WS, OWNER, [{ trackTitle: "no id" }]), "id-required");
  await failsWith(copyDeviceRelease(runner, WS, OWNER, "nope"), "bad-items");
  assert.equal((await actions(db)).filter((x) => x === "release.device_copy").length, 2);
  await db.close();
});

test("workspace scope: another workspace sees nothing of the queue and can't touch it by id", async () => {
  const { db, runner } = await freshDb();
  const { rows } = await db.query<{ id: string }>("INSERT INTO workspaces (slug, name) VALUES ('other', 'Other') RETURNING id");
  const other = rows[0].id;
  const snap = await queue(runner);
  const view = await getRelease(runner, other);
  assert.equal(view.items.length + view.batches.length, 0);
  await failsWith(updateItem(runner, other, OWNER, snap.items[0].id, { description: "x" }, snap.items[0].rev), "not-found", 404);
  await failsWith(decideBatch(runner, other, OWNER, snap.batches[0].id, "approved", "waiting"), "not-found", 404);
  assert.equal((await getRelease(runner, WS)).batches[0].status, "waiting");
  await db.close();
});

test("migration 0013 applies on top of an existing database and re-running does nothing", async () => {
  const db = new PGlite();
  const all = loadMigrations();
  await applyMigrations(db, all.filter((m) => m.id < "0013"));
  await db.query("INSERT INTO tasks (workspace_id, title) VALUES ($1, 'older task')", [WS]);
  await applyMigrations(db, all);
  assert.equal((await applyMigrations(db, all)).applied.length, 0);
  assert.equal((await getRelease(db as unknown as Runner, WS)).items.length, 0);
  await db.close();
});

test("the server manifest: read only from the configured file, never reveals its path, and feeds the same import", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mothership-manifest-"));
  const file = join(dir, "uploads.json");
  writeFileSync(file, sample(3));
  try {
    assert.equal(manifestConfigured({}), false);
    await failsWith(readManifestText({}), "manifest-not-configured", 404);
    await assert.rejects(readManifestText({ MOTHERSHIP_RELEASE_MANIFEST: join(dir, "missing.json") }), (e: unknown) => {
      return e instanceof DataError && e.code === "manifest-unreadable" && !e.message.includes(dir);
    });
    await assert.rejects(readManifestText({ MOTHERSHIP_RELEASE_MANIFEST: dir }), (e: unknown) => e instanceof DataError && e.code === "manifest-unreadable");
    const text = await readManifestText({ MOTHERSHIP_RELEASE_MANIFEST: file });
    const { db, runner } = await freshDb();
    const snap = await importRelease(runner, WS, OWNER, text, undefined, "manifest");
    assert.equal(snap.created, 3);
    assert.ok(!JSON.stringify(snap).includes("/private/"), "the response holds file names, not paths");
    await db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("nothing in the app can upload: no YouTube API address or token handling exists in the source", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const bad = /googleapis\.com\/upload|youtube\.googleapis|oauth2\.googleapis|accounts\.google\.com\/o\/oauth|googleapis\b.*youtube/i;
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) && !n.endsWith(".test.ts") ? [p] : [];
    });
  for (const file of walk(root)) assert.ok(!bad.test(readFileSync(file, "utf8")), `${file} must not talk to YouTube`);
});
