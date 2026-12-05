import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { applyMigrations } from "../db/migrate.ts";
import { describeConnection, readDbConfig } from "./db-config.ts";
import { isSameOrigin } from "../auth/origin.ts";
import {
  DataError,
  MAX_DOCUMENT_BYTES,
  exportBackup,
  getDocument,
  importBackup,
  putDocument,
} from "./documents.ts";
import { archiveMemory, copyDeviceMemories, createMemory, listMemories } from "./memories.ts";
import { DEFAULT_WORKSPACE_ID, inWorkspace, type Runner } from "./tx.ts";

const WS = DEFAULT_WORKSPACE_ID;
const OWNER = "owner@mothership.test";

async function freshDb() {
  const db = new PGlite();
  await applyMigrations(db);
  return { db, runner: db as unknown as Runner };
}

async function auditActions(db: PGlite): Promise<string[]> {
  const { rows } = await db.query<{ action: string }>("SELECT action FROM audit_records ORDER BY created_at, id");
  return rows.map((r) => r.action);
}

async function failsWith(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error: unknown) => error instanceof DataError && error.code === code);
}

test("database config: only a local PGlite database is ever accepted", () => {
  assert.equal(readDbConfig({}).kind, "none");
  assert.equal(readDbConfig({ MOTHERSHIP_DATABASE_URL: "  " }).kind, "none");
  assert.equal(readDbConfig({ MOTHERSHIP_DATABASE_URL: "pglite://memory" }).kind, "pglite-memory");
  assert.deepEqual(readDbConfig({ MOTHERSHIP_DATABASE_URL: "pglite:.data/pglite-app" }), {
    kind: "pglite-dir",
    dir: ".data/pglite-app",
  });
  // The .env.example style placeholder counts as not configured.
  assert.equal(readDbConfig({ MOTHERSHIP_DATABASE_URL: "postgres://user:replace-with-password@example.com/db" }).kind, "none");
  assert.equal(readDbConfig({ MOTHERSHIP_DATABASE_URL: "pglite:../outside" }).kind, "invalid");
  assert.equal(readDbConfig({ MOTHERSHIP_DATABASE_URL: "sqlite:thing" }).kind, "invalid");
});

test("database config: a hosted address is refused unless Cody sets the flag", () => {
  const url = "postgres://app:s3cret@db.internal.test:5432/mothership";
  const refused = readDbConfig({ MOTHERSHIP_DATABASE_URL: url });
  assert.equal(refused.kind, "refused");
  assert.equal(readDbConfig({ MOTHERSHIP_DATABASE_URL: url, MOTHERSHIP_ALLOW_REMOTE_DB: "true" }).kind, "refused", "only exactly 1 counts");
  assert.equal(readDbConfig({ MOTHERSHIP_ALLOW_REMOTE_DB: "1" }).kind, "none", "the flag alone connects to nothing");
  // The refusal text never repeats the URL (it may contain a password).
  assert.ok(!JSON.stringify(refused).includes("s3cret"));
});

test("database config: with the flag, a Postgres address is parsed and TLS stays mandatory", () => {
  const flagged = (url: string) => readDbConfig({ MOTHERSHIP_DATABASE_URL: url, MOTHERSHIP_ALLOW_REMOTE_DB: "1" });
  const ok = flagged("postgresql://cody:p%40ss%2Fword@ep-quiet-pond-123-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require");
  assert.equal(ok.kind, "postgres");
  assert.deepEqual((ok as { connection: unknown }).connection, {
    host: "ep-quiet-pond-123-pooler.us-east-2.aws.neon.tech",
    port: 5432,
    user: "cody",
    password: "p@ss/word",
    database: "neondb",
  });
  assert.equal(flagged("postgres://u:p@db.test:6543/app").kind, "postgres", "no sslmode means TLS (the default)");
  assert.equal(flagged("postgres://u:p@db.test/app?sslmode=verify-full").kind, "postgres");
  for (const weak of ["disable", "allow", "prefer", "no-verify"]) {
    const refused = flagged(`postgres://u:topsecret@db.test/app?sslmode=${weak}`);
    assert.equal(refused.kind, "refused", `sslmode=${weak} is refused`);
    assert.ok(!JSON.stringify(refused).includes("topsecret"));
  }
  assert.equal(flagged("postgres://u:p@db.test/app?host=/var/run/postgresql").kind, "refused");
  assert.equal(flagged("postgres://u:p@db.test/app?sslrootcert=/tmp/x.pem").kind, "refused");
  assert.equal(flagged("postgres://u:p@/app").kind, "refused");
  assert.equal(flagged("postgres://:p@db.test/app").kind, "refused", "user required");
  assert.equal(flagged("postgres://u:p@db.test").kind, "refused", "database required");
  assert.equal(flagged("postgres://u:p@db.test:99999/app").kind, "refused");
  assert.equal(flagged("mysql://u:p@db.test/app").kind, "refused");
  // The example address in .env.example is a placeholder, so it counts as not configured.
  assert.equal(flagged("postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require").kind, "none");
  assert.equal(describeConnection((ok as { connection: Parameters<typeof describeConnection>[0] }).connection), "ep-quiet-pond-123-pooler.us-east-2.aws.neon.tech:5432/neondb");
});

test("same-origin check: cross-site browser writes are refused", () => {
  const h = (o: Record<string, string>) => ({ get: (n: string) => o[n.toLowerCase()] ?? null });
  assert.equal(isSameOrigin(h({ host: "127.0.0.1:3100", origin: "http://127.0.0.1:3100" })), true);
  assert.equal(isSameOrigin(h({ host: "127.0.0.1:3100", origin: "https://evil.test" })), false);
  assert.equal(isSameOrigin(h({ host: "app.test", origin: "not a url" })), false);
  assert.equal(isSameOrigin(h({ host: "app.test" })), true);
});

test("documents: write, read back, version, and audit without storing the content", async () => {
  const { db, runner } = await freshDb();
  assert.equal(await getDocument(runner, WS, "today"), null);

  const first = await putDocument(runner, WS, OWNER, "today", { focus: "Ship the thing", keyTasks: ["a"] });
  assert.equal(first.version, 1);
  const second = await putDocument(runner, WS, OWNER, "today", { focus: "Changed" }, { expectedVersion: 1 });
  assert.equal(second.version, 2);
  assert.deepEqual((await getDocument(runner, WS, "today"))?.value, { focus: "Changed" });

  await failsWith(putDocument(runner, WS, OWNER, "today", { focus: "stale" }, { expectedVersion: 1 }), "version-conflict");
  assert.equal((await getDocument(runner, WS, "today"))?.version, 2, "a refused write changes nothing");

  assert.deepEqual(await auditActions(db), ["room_document.write", "room_document.write"], "reads and refused writes are not logged as writes");
  const { rows } = await db.query<{ details: Record<string, unknown>; actor_id: string; actor_type: string }>(
    "SELECT details, actor_id, actor_type FROM audit_records LIMIT 1",
  );
  assert.equal(rows[0].actor_id, OWNER);
  assert.equal(rows[0].actor_type, "owner");
  assert.ok(!JSON.stringify(rows[0].details).includes("Ship the thing"), "audit never holds the content");
  await db.close();
});

test("documents: only shell data keys, only JSON of a sane size", async () => {
  const { db, runner } = await freshDb();
  for (const key of ["aiKey", "coreKey", "../etc", "workspaces", "Today"]) {
    await failsWith(putDocument(runner, WS, OWNER, key, "x"), "unknown-document");
  }
  await failsWith(putDocument(runner, WS, OWNER, "today", "x".repeat(MAX_DOCUMENT_BYTES + 1)), "too-large");
  assert.deepEqual(await auditActions(db), []);
  await db.close();
});

test("the app role is workspace-scoped: another workspace cannot see or change documents", async () => {
  const { db, runner } = await freshDb();
  const { rows } = await db.query<{ id: string }>("INSERT INTO workspaces (slug, name) VALUES ('other', 'Other') RETURNING id");
  const other = rows[0].id;
  await putDocument(runner, WS, OWNER, "goals", [{ name: "private goal" }]);
  assert.equal(await getDocument(runner, other, "goals"), null);
  await putDocument(runner, other, OWNER, "goals", [{ name: "other goal" }]);
  assert.deepEqual((await getDocument(runner, WS, "goals"))?.value, [{ name: "private goal" }]);

  // The app role cannot even forge a row for a different workspace.
  await assert.rejects(
    inWorkspace(runner, WS, (tx) =>
      tx.query("INSERT INTO room_documents (workspace_id, key, value) VALUES ($1, 'habits', '[]')", [other]),
    ),
  );
  // And it cannot edit or erase the audit log.
  await assert.rejects(inWorkspace(runner, WS, (tx) => tx.exec("DELETE FROM audit_records")));
  await db.close();
});

test("shell backup: import into the database, credentials never stored, export round-trips", async () => {
  const { db, runner } = await freshDb();
  const payload = {
    format: "utcos-shell-backup",
    version: 1,
    keys: {
      "utcos-shell:today": JSON.stringify({ focus: "From backup", keyTasks: ["one", "two"] }),
      "utcos-shell:habits": JSON.stringify([{ name: "Walk", streak: 3 }]),
      "utcos-shell:goals": JSON.stringify([{ name: "Launch", done: false }]),
      "utcos-shell:aiKey": JSON.stringify("sk-should-never-be-stored"),
      "utcos-shell:coreKey": JSON.stringify("also-never"),
      "utcos-shell:somethingUnknown": JSON.stringify("skipped"),
      "utcos-shell:broken": "{not json",
    },
  };
  const result = await importBackup(runner, WS, OWNER, payload);
  assert.deepEqual(result.keys.sort(), ["goals", "habits", "today"]);

  const { rows } = await db.query<{ key: string }>("SELECT key FROM room_documents ORDER BY key");
  assert.deepEqual(rows.map((r) => r.key), ["goals", "habits", "today"]);
  const dump = JSON.stringify((await db.query("SELECT * FROM room_documents")).rows);
  assert.ok(!dump.includes("sk-should-never-be-stored") && !dump.includes("also-never"));

  const exported = await exportBackup(runner, WS);
  assert.equal(exported.format, "utcos-shell-backup");
  assert.equal(exported.version, 1);
  // Postgres JSONB may reorder object keys, so compare the parsed values.
  const parsed = (keys: Record<string, string>) => Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, JSON.parse(v)]));
  assert.deepEqual(parsed(exported.keys), {
    "utcos-shell:goals": [{ name: "Launch", done: false }],
    "utcos-shell:habits": [{ name: "Walk", streak: 3 }],
    "utcos-shell:today": { focus: "From backup", keyTasks: ["one", "two"] },
  });
  assert.ok(!JSON.stringify(exported).includes("aiKey"));

  // The export is itself an importable backup.
  const second = await PGlite.create();
  await applyMigrations(second);
  const again = await importBackup(second as unknown as Runner, WS, OWNER, exported);
  assert.equal(again.imported, 3);
  assert.deepEqual((await exportBackup(second as unknown as Runner, WS)).keys, exported.keys);

  assert.deepEqual(await auditActions(db), ["backup.import"]);
  await second.close();
  await db.close();
});

test("shell backup: bad files change nothing and write no audit row", async () => {
  const { db, runner } = await freshDb();
  await failsWith(importBackup(runner, WS, OWNER, { format: "other", keys: {} }), "bad-format");
  await failsWith(importBackup(runner, WS, OWNER, { format: "utcos-shell-backup", keys: { "utcos-shell:aiKey": '"x"' } }), "empty-backup");
  await failsWith(importBackup(runner, WS, OWNER, { format: "utcos-shell-backup", keys: { "utcos-shell:unknown": '"x"' } }), "empty-backup");
  assert.equal((await db.query("SELECT 1 FROM room_documents")).rows.length, 0);
  assert.deepEqual(await auditActions(db), []);
  await db.close();
});

test("memories: create, list, archive, with audit and legacy-table compatibility", async () => {
  const { db, runner } = await freshDb();
  await failsWith(createMemory(runner, WS, OWNER, { title: "   " }), "title-required");

  const a = await createMemory(runner, WS, OWNER, { title: "Gate code", detail: "1234 is a fake example" });
  const b = await createMemory(runner, WS, OWNER, { title: "Second idea" });
  assert.equal(b.detail, "");
  const listed = await listMemories(runner, WS);
  assert.deepEqual(listed.map((m) => m.title).sort(), ["Gate code", "Second idea"]);

  // Stored in the existing memories table, in the default workspace, flagged as created by the owner.
  const { rows } = await db.query<{ workspace_id: string; created_by: string; source: string }>(
    "SELECT workspace_id, created_by, source FROM memories WHERE id = $1",
    [a.id],
  );
  assert.equal(rows[0].workspace_id, WS);
  assert.equal(rows[0].created_by, "owner");
  assert.equal(rows[0].source, "mothership");

  await archiveMemory(runner, WS, OWNER, a.id);
  assert.deepEqual((await listMemories(runner, WS)).map((m) => m.title), ["Second idea"]);
  assert.equal((await db.query("SELECT 1 FROM memories WHERE id = $1", [a.id])).rows.length, 1, "archived, not erased");
  await failsWith(archiveMemory(runner, WS, OWNER, a.id), "not-found");
  await failsWith(archiveMemory(runner, WS, OWNER, "not-a-uuid"), "bad-id");

  assert.deepEqual(await auditActions(db), ["memory.create", "memory.create", "memory.archive"]);
  const audit = JSON.stringify((await db.query("SELECT details FROM audit_records")).rows);
  assert.ok(!audit.includes("Gate code") && !audit.includes("1234"), "audit never holds memory text");
  await db.close();
});

test("memories: copying device memories is idempotent", async () => {
  const { db, runner } = await freshDb();
  const device = [
    { id: "lm1", title: "From the phone", detail: "saved offline", bucket: "inbox", local: true },
    { id: "lm2", title: "Another", detail: "" },
  ];
  assert.deepEqual(await copyDeviceMemories(runner, WS, OWNER, device), { copied: 2, skipped: 0 });
  assert.deepEqual(await copyDeviceMemories(runner, WS, OWNER, device), { copied: 0, skipped: 2 });
  assert.equal((await listMemories(runner, WS)).length, 2);
  await failsWith(copyDeviceMemories(runner, WS, OWNER, "nope"), "bad-items");
  await failsWith(copyDeviceMemories(runner, WS, OWNER, [{ id: "x", title: "" }]), "title-required");
  assert.equal((await listMemories(runner, WS)).length, 2, "a bad item rolls the whole copy back");
  await db.close();
});

test("two concurrent writes do not corrupt each other", async () => {
  const { db, runner } = await freshDb();
  await Promise.all([
    putDocument(runner, WS, OWNER, "today", { n: 1 }),
    putDocument(runner, WS, OWNER, "habits", [{ name: "x" }]),
    createMemory(runner, WS, OWNER, { title: "parallel" }),
  ]);
  assert.equal((await auditActions(db)).length, 3);
  await db.close();
});
