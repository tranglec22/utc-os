import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { applyMigrations, loadMigrations } from "./migrate.ts";

/** Spec section 46 entity -> table that stores it. */
export const SPEC_46_TABLES: Record<string, string> = {
  Users: "users",
  Workspaces: "workspaces",
  Agents: "agents",
  "Agent profiles": "agent_profiles",
  Conversations: "conversations",
  Messages: "messages",
  Memories: "memories",
  "Knowledge items": "knowledge_items",
  "Graph nodes": "graph_nodes",
  "Graph relationships": "graph_relationships",
  Files: "files",
  Projects: "projects",
  Tasks: "tasks",
  Missions: "missions",
  Workflows: "workflows",
  "Workflow runs": "workflow_runs",
  Skills: "skills",
  Tools: "tools",
  Connections: "connections",
  Approvals: "approvals",
  Events: "agent_events",
  Leads: "leads",
  Customers: "customers",
  Estimates: "estimates",
  Songs: "songs",
  Albums: "albums",
  "Audio versions": "audio_versions",
  Artwork: "artwork",
  Releases: "releases",
  "Social campaigns": "social_campaigns",
  "Financial records": "financial_records",
  Snapshots: "snapshots",
  "Audit records": "audit_records",
};

const DEFAULT_WS = "00000000-0000-4000-8000-000000000001";

async function freshDb() {
  const db = new PGlite();
  await applyMigrations(db);
  return db;
}

async function tables(db: PGlite): Promise<Set<string>> {
  const { rows } = await db.query<{ table_name: string }>(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
  );
  return new Set(rows.map((r) => r.table_name));
}

async function rejects(db: PGlite, sql: string, params: unknown[] = []) {
  await assert.rejects(() => db.query(sql, params));
}

test("migrations apply cleanly and cover every entity named in spec section 46", async () => {
  const db = await freshDb();
  const present = await tables(db);
  const missing = Object.entries(SPEC_46_TABLES).filter(([, table]) => !present.has(table));
  assert.deepEqual(missing, [], "every spec 46 entity has a table");
  assert.equal(Object.keys(SPEC_46_TABLES).length, 33);
  await db.close();
});

test("re-running is a no-op, and editing an applied migration is refused", async () => {
  const db = await freshDb();
  const again = await applyMigrations(db);
  assert.equal(again.applied.length, 0);
  assert.equal(again.skipped.length, loadMigrations().length);

  const tampered = loadMigrations().map((m, i) => (i === 0 ? { ...m, checksum: "0".repeat(64) } : m));
  await assert.rejects(() => applyMigrations(db, tampered), /already applied with different contents/);
  await db.close();
});

test("a failing migration rolls back fully", async () => {
  const db = new PGlite();
  const broken = [{ id: "9999_broken", sql: "CREATE TABLE half_done (id INT); SELECT nope_column FROM half_done;", checksum: "x" }];
  await assert.rejects(() => applyMigrations(db, broken), /rolled back/);
  assert.equal((await tables(db)).has("half_done"), false);
  await db.close();
});

test("stable ids: every spec table has a primary key, and domain tables use UUIDs", async () => {
  const db = await freshDb();
  const { rows } = await db.query<{ table_name: string; data_type: string }>(`
    SELECT tc.table_name, c.data_type
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage k ON k.constraint_name = tc.constraint_name AND k.table_name = tc.table_name
    JOIN information_schema.columns c ON c.table_name = k.table_name AND c.column_name = k.column_name
    WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema = 'public'`);
  const pk = new Map(rows.map((r) => [r.table_name, r.data_type]));
  for (const table of Object.values(SPEC_46_TABLES)) {
    assert.ok(pk.has(table), `${table} has a primary key`);
    // agent_events keeps its legacy BIGSERIAL id so existing rows and references survive.
    if (table !== "agent_events") assert.equal(pk.get(table), "uuid", `${table} uses a uuid id`);
  }
  await db.close();
});

test("workspace-level authorization: every workspace-owned table has a required workspace_id and RLS", async () => {
  const db = await freshDb();
  const exempt = new Set(["users", "workspaces"]);
  const { rows } = await db.query<{ table_name: string; is_nullable: string }>(
    "SELECT table_name, is_nullable FROM information_schema.columns WHERE table_schema='public' AND column_name='workspace_id'",
  );
  const ws = new Map(rows.map((r) => [r.table_name, r.is_nullable]));
  const { rows: rls } = await db.query<{ relname: string; relrowsecurity: boolean }>(
    "SELECT relname, relrowsecurity FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace",
  );
  const rlsOn = new Map(rls.map((r) => [r.relname, r.relrowsecurity]));
  for (const table of Object.values(SPEC_46_TABLES)) {
    if (exempt.has(table)) continue;
    assert.ok(ws.has(table), `${table} has workspace_id`);
    // Audit records may outlive a deleted workspace (ON DELETE SET NULL); everything else must be scoped.
    if (table !== "audit_records") assert.equal(ws.get(table), "NO", `${table}.workspace_id is NOT NULL`);
    assert.equal(rlsOn.get(table), true, `${table} has row-level security enabled`);
  }
  await db.close();
});

test("RLS: the app role only sees and writes rows in its own workspace", async () => {
  const db = await freshDb();
  const { rows } = await db.query<{ id: string }>(
    "INSERT INTO workspaces (slug, name) VALUES ('up2code', 'UP2CODE') RETURNING id",
  );
  const other = rows[0].id;
  await db.query("INSERT INTO projects (workspace_id, name) VALUES ($1, 'Default project'), ($2, 'UP2CODE project')", [
    DEFAULT_WS,
    other,
  ]);

  await db.exec("SET ROLE mothership_app");
  await db.query("SELECT set_config('app.workspace_id', $1, false)", [DEFAULT_WS]);
  const visible = await db.query<{ name: string }>("SELECT name FROM projects ORDER BY name");
  assert.deepEqual(visible.rows.map((r) => r.name), ["Default project"]);
  await rejects(db, "INSERT INTO projects (workspace_id, name) VALUES ($1, 'Sneaky')", [other]);
  await db.query("INSERT INTO projects (workspace_id, name) VALUES ($1, 'Allowed')", [DEFAULT_WS]);

  await db.query("SELECT set_config('app.workspace_id', '', false)");
  assert.equal((await db.query("SELECT * FROM projects")).rows.length, 0, "no workspace set means no rows");
  await rejects(db, "DELETE FROM audit_records");
  await rejects(db, "INSERT INTO users (email) VALUES ('intruder@mothership.test')");
  await db.exec("RESET ROLE");
  await db.close();
});

test("RLS: watchers (migration 0012) are workspace scoped for the app role and cannot be switched on without a run", async () => {
  const db = await freshDb();
  const { rows } = await db.query<{ id: string }>("INSERT INTO workspaces (slug, name) VALUES ('other-w', 'Other') RETURNING id");
  const other = rows[0].id;
  const { rows: flags } = await db.query<{ relrowsecurity: boolean }>("SELECT relrowsecurity FROM pg_class WHERE relname = 'watchers'");
  assert.equal(flags[0].relrowsecurity, true);
  await db.query("INSERT INTO watchers (workspace_id, kind, name) VALUES ($1, 'custom', 'mine'), ($2, 'custom', 'theirs')", [DEFAULT_WS, other]);
  await db.exec("SET ROLE mothership_app");
  await db.query("SELECT set_config('app.workspace_id', $1, false)", [DEFAULT_WS]);
  assert.deepEqual((await db.query<{ name: string }>("SELECT name FROM watchers")).rows.map((r) => r.name), ["mine"]);
  await rejects(db, "INSERT INTO watchers (workspace_id, kind, name) VALUES ($1, 'custom', 'sneaky')", [other]);
  await rejects(db, "UPDATE watchers SET enabled = true");
  await db.exec("RESET ROLE");
  await db.close();
});

test("owner-only: at most one owner user, and audit records are append-only", async () => {
  const db = await freshDb();
  await db.query("INSERT INTO users (email, role) VALUES ('owner@mothership.test', 'owner')");
  await rejects(db, "INSERT INTO users (email, role) VALUES ('second@mothership.test', 'owner')");
  await rejects(db, "INSERT INTO users (email) VALUES ('Mixed@Case.test')");

  await db.query("INSERT INTO audit_records (workspace_id, actor_type, action) VALUES ($1, 'owner', 'login')", [DEFAULT_WS]);
  await rejects(db, "UPDATE audit_records SET action = 'edited'");
  await rejects(db, "DELETE FROM audit_records");
  await db.close();
});

test("honesty rules are enforced by constraints, not just UI", async () => {
  const db = await freshDb();
  const ws = DEFAULT_WS;
  const { rows: conv } = await db.query<{ id: string }>("INSERT INTO conversations (workspace_id) VALUES ($1) RETURNING id", [ws]);
  const { rows: agent } = await db.query<{ id: string }>(
    "INSERT INTO agents (workspace_id, slug, name, kind) VALUES ($1, 'axion', 'AXION', 'master') RETURNING id",
    [ws],
  );
  // An "agent reply" without a real provider/model is rejected (never simulate an AI connection).
  await rejects(db, "INSERT INTO messages (workspace_id, conversation_id, author_type, author_agent_id, content) VALUES ($1,$2,'agent',$3,'hi')", [
    ws,
    conv[0].id,
    agent[0].id,
  ]);
  await db.query(
    "INSERT INTO messages (workspace_id, conversation_id, author_type, content) VALUES ($1, $2, 'owner', 'hello')",
    [ws, conv[0].id],
  );
  // Connections start not connected and can't claim "connected" without a recorded success.
  const { rows: c } = await db.query<{ auth_state: string }>(
    "INSERT INTO connections (workspace_id, provider, display_name) VALUES ($1, 'google-drive', 'Drive') RETURNING auth_state",
    [ws],
  );
  assert.equal(c[0].auth_state, "not_connected");
  await rejects(db, "INSERT INTO connections (workspace_id, provider, display_name, auth_state) VALUES ($1, 'x', 'X', 'connected')", [ws]);
  // External / financial tools always require approval; sending, publishing, posting need an approval row.
  await rejects(db, "INSERT INTO tools (workspace_id, slug, name, permission_scope, requires_approval) VALUES ($1,'mail','Mail','external',false)", [ws]);
  await rejects(db, "INSERT INTO estimates (workspace_id, status) VALUES ($1, 'sent')", [ws]);
  await rejects(db, "INSERT INTO social_campaigns (workspace_id, title, status) VALUES ($1, 'Drop', 'scheduled')", [ws]);
  await rejects(db, "INSERT INTO approvals (workspace_id, subject_type, subject_id, summary, status) VALUES ($1,'estimate','1','x','approved')", [ws]);
  await db.close();
});

test("existing data survives: the legacy server schema migrates in place, nothing duplicated", async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const legacySql = readFileSync(new URL("../../../../../server/db/schema.sql", import.meta.url), "utf8");
  await db.exec(legacySql);
  await db.query(
    "INSERT INTO memories (id, title, detail, workspace) VALUES ('11111111-1111-4111-8111-111111111111', 'Keep me', 'legacy row', 'All work'), ('22222222-2222-4222-8222-222222222222', 'UP2CODE note', 'legacy row 2', 'UP2CODE')",
  );
  await db.query("INSERT INTO agent_events (agent_id, event_type) VALUES ('bastion', 'review')");
  await db.query("INSERT INTO vault_entries (title, secret_ciphertext) VALUES ('legacy secret', '\\x00ff'::bytea)");

  await applyMigrations(db);

  const mems = await db.query<{ id: string; title: string; workspace: string; slug: string }>(
    "SELECT m.id, m.title, m.workspace, w.slug FROM memories m JOIN workspaces w ON w.id = m.workspace_id ORDER BY m.title",
  );
  assert.deepEqual(
    mems.rows.map((r) => [r.id, r.title, r.workspace, r.slug]),
    [
      ["11111111-1111-4111-8111-111111111111", "Keep me", "All work", "all-work"],
      ["22222222-2222-4222-8222-222222222222", "UP2CODE note", "UP2CODE", "up2code"],
    ],
  );
  const counts = await db.query<{ e: number; v: number; m: number }>(
    "SELECT (SELECT count(*)::int FROM agent_events) e, (SELECT count(*)::int FROM vault_entries) v, (SELECT count(*)::int FROM memories) m",
  );
  assert.deepEqual(counts.rows[0], { e: 1, v: 1, m: 2 });
  const tbls = await tables(db);
  assert.equal([...tbls].filter((t) => t === "memories" || t === "events").join(","), "memories", "no duplicate events/memories tables");

  // The legacy server's insert (no workspace_id) still works after the column is NOT NULL.
  await db.query("INSERT INTO memories (title, detail, workspace) VALUES ('New from legacy server', 'x', 'Music')");
  const music = await db.query<{ slug: string }>(
    "SELECT w.slug FROM memories m JOIN workspaces w ON w.id = m.workspace_id WHERE m.title = 'New from legacy server'",
  );
  assert.equal(music.rows[0].slug, "music");
  await db.query("INSERT INTO agent_events (agent_id, event_type) VALUES ('kara', 'route')");
  await db.close();
});

test("room_documents: workspace-scoped with row-level security, keys mirror shell names", async () => {
  const db = await freshDb();
  const { rows } = await db.query<{ relrowsecurity: boolean }>(
    "SELECT relrowsecurity FROM pg_class WHERE relname = 'room_documents' AND relnamespace = 'public'::regnamespace",
  );
  assert.equal(rows[0].relrowsecurity, true);
  await rejects(db, "INSERT INTO room_documents (workspace_id, key, value) VALUES ($1, 'bad key!', '{}')", [DEFAULT_WS]);
  await rejects(db, "INSERT INTO room_documents (workspace_id, key, value, source) VALUES ($1, 'today', '{}', 'weird')", [DEFAULT_WS]);
  await db.query("INSERT INTO room_documents (workspace_id, key, value) VALUES ($1, 'today', '{}')", [DEFAULT_WS]);
  await db.query("UPDATE room_documents SET value = '{\"a\":1}' WHERE key = 'today'");
  const { rows: after } = await db.query<{ updated_at: Date; created_at: Date }>("SELECT updated_at, created_at FROM room_documents");
  assert.ok(after[0].updated_at >= after[0].created_at);
  await db.close();
});
