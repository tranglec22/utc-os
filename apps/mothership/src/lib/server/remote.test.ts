import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import tls from "node:tls";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { applyMigrations, loadMigrations } from "../db/migrate.ts";
import { putDocument, getDocument } from "../data/documents.ts";
import { createRecord, listRecords, updateRecord } from "../data/records.ts";
import { DEFAULT_WORKSPACE_ID } from "../data/tx.ts";
import { getDb } from "./db.ts";
import { checkRemoteReady, createRemoteExecutor, createRemoteRunner } from "./remote.ts";

/**
 * The hosted-database driver, exercised against a LOCAL stand-in only:
 *   PGlite served over the Postgres wire protocol on 127.0.0.1, behind a small TLS front door that
 *   uses a throwaway self-signed certificate made for this test. No network, no account, no real database.
 * This proves the driver, the TLS requirement and the role switching work. It does NOT prove anything
 * about Neon or Vercel themselves; that stays Unverified until Cody connects his own.
 */

const WS = DEFAULT_WORKSPACE_ID;
let dir: string;
let backend: PGlite;
let socketServer: PGLiteSocketServer;
let backendPort = 0;
let tlsServer: net.Server;
let tlsPort = 0;
let ca = "";
const live = new Set<net.Socket>();

const freePort = () =>
  new Promise<number>((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });

before(async () => {
  dir = mkdtempSync(join(tmpdir(), "ms-tls-"));
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=localhost",
    "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1",
    "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem"),
  ], { stdio: "ignore" });
  const key = readFileSync(join(dir, "key.pem"));
  const cert = readFileSync(join(dir, "cert.pem"));
  ca = cert.toString();

  backend = new PGlite();
  await backend.waitReady;
  backendPort = await freePort();
  socketServer = new PGLiteSocketServer({ db: backend, port: backendPort, host: "127.0.0.1" });
  await socketServer.start();

  // Postgres TLS: the client sends an 8-byte SSLRequest, the server answers 'S', then the TLS handshake starts.
  tlsServer = net.createServer((raw) => {
    live.add(raw);
    raw.on("close", () => live.delete(raw));
    raw.on("error", () => undefined);
    raw.once("data", (first) => {
      const isSslRequest = first.length >= 8 && first.readInt32BE(0) === 8 && first.readInt32BE(4) === 80877103;
      if (!isSslRequest) {
        raw.destroy(); // a client that does not ask for TLS gets nothing
        return;
      }
      raw.write("S");
      const secure = new tls.TLSSocket(raw, { isServer: true, key, cert });
      secure.on("error", () => undefined);
      const upstream = net.connect(backendPort, "127.0.0.1");
      upstream.on("error", () => secure.destroy());
      secure.on("close", () => upstream.destroy());
      secure.pipe(upstream);
      upstream.pipe(secure);
    });
  });
  tlsPort = await freePort();
  await new Promise<void>((resolve) => tlsServer.listen(tlsPort, "127.0.0.1", resolve));
});

after(async () => {
  for (const s of live) s.destroy();
  tlsServer.close();
  await socketServer.stop();
  await backend.close();
  rmSync(dir, { recursive: true, force: true });
});

const conn = (port: number) => ({ host: "localhost", port, user: "postgres", password: "unused-local-test", database: "postgres" });

test("hosted driver: refuses a server whose certificate is not trusted (TLS is verified)", async () => {
  const runner = await createRemoteRunner(conn(tlsPort), { max: 1 }); // default trust store: our throwaway cert is unknown
  await assert.rejects(runner.ping(), (e: unknown) => /self.signed|unable to verify|certificate/i.test((e as Error).message));
  await runner.close();
});

test("hosted driver: refuses a server that offers no TLS at all", async () => {
  const runner = await createRemoteRunner(conn(backendPort), { max: 1 }); // the plain backend, no TLS front door
  await assert.rejects(runner.ping(), (e: unknown) => /does not support SSL|ssl/i.test((e as Error).message));
  await runner.close();
});

test("hosted driver: migrations over TLS, then readiness, then the real data layer", async () => {
  const trust = { ca };
  const exec = await createRemoteExecutor(conn(tlsPort), { tls: trust });
  const result = await applyMigrations(exec, loadMigrations());
  assert.equal(result.applied.length, loadMigrations().length);
  const again = await applyMigrations(exec, loadMigrations());
  assert.equal(again.applied.length, 0, "re-running changes nothing");
  await exec.close();

  const runner = await createRemoteRunner(conn(tlsPort), { tls: trust, max: 1 });
  await runner.ping();
  const ids = loadMigrations().map((m) => m.id);
  assert.deepEqual(await checkRemoteReady(runner, ids), { ok: true, migrations: ids.length });
  const behind = await checkRemoteReady(runner, [...ids, "9999_future"]);
  assert.equal(behind.ok, false);
  assert.match((behind as { reason: string }).reason, /behind by 1 migration/);

  // Documents, memories-style records, audit rows: same code as the local database, over the pg driver.
  const doc = await putDocument(runner, WS, "owner@mothership.test", "today", { focus: "over TLS" });
  assert.equal(doc.version, 1);
  assert.deepEqual((await getDocument(runner, WS, "today"))?.value, { focus: "over TLS" });
  const task = (await createRecord(runner, WS, "owner@mothership.test", "tasks", { title: "hosted task", priority: 2 })) as unknown as { id: string; rev: string };
  await updateRecord(runner, WS, "owner@mothership.test", "tasks", task.id, { status: "done" }, task.rev);
  await assert.rejects(
    updateRecord(runner, WS, "owner@mothership.test", "tasks", task.id, { status: "blocked" }, task.rev),
    (e: unknown) => (e as { status?: number }).status === 409,
  );
  const listed = (await listRecords(runner, WS, "tasks")) as unknown as { status: string; priority: number }[];
  assert.equal(listed[0].status, "done");
  assert.equal(listed[0].priority, 2, "numbers come back as numbers, not strings");

  // The audit rows landed in the same database.
  const { rows } = await backend.query<{ action: string }>("SELECT action FROM audit_records ORDER BY created_at, id");
  assert.deepEqual(rows.map((r) => r.action), ["room_document.write", "task.create", "task.update"]);

  // The restricted role is really in force over this connection: a raw write to another workspace is refused.
  await assert.rejects(
    runner.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE mothership_app");
      await tx.query("SELECT set_config('app.workspace_id', $1, true)", [WS]);
      await tx.query("INSERT INTO workspaces (slug, name) VALUES ('sneaky', 'Sneaky')");
    }),
  );
  await runner.close();
});

test("hosted driver: a failed unit of work rolls back completely and the pool keeps working", async () => {
  const runner = await createRemoteRunner(conn(tlsPort), { tls: { ca }, max: 1 });
  await assert.rejects(
    runner.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE mothership_app");
      await tx.query("SELECT set_config('app.workspace_id', $1, true)", [WS]);
      await tx.query("INSERT INTO room_documents (workspace_id, key, value) VALUES ($1, 'goals', '[1]')", [WS]);
      throw new Error("boom");
    }),
    /boom/,
  );
  assert.equal(await getDocument(runner, WS, "goals"), null);
  assert.ok(await getDocument(runner, WS, "today"), "the next request on the same pool works");
  await runner.close();
});

test("app wiring: getDb reports a plain-words reason for an untrusted certificate or missing TLS, never the password", async () => {
  const url = (port: number) => `postgresql://postgres:hunter2-not-real@localhost:${port}/postgres?sslmode=require`;
  const untrusted = await getDb({ MOTHERSHIP_ALLOW_REMOTE_DB: "1", MOTHERSHIP_DATABASE_URL: url(tlsPort) });
  assert.equal(untrusted.connected, false);
  assert.match((untrusted as { reason: string }).reason, /TLS certificate could not be verified/);
  const noTls = await getDb({ MOTHERSHIP_ALLOW_REMOTE_DB: "1", MOTHERSHIP_DATABASE_URL: url(backendPort) });
  assert.equal(noTls.connected, false);
  assert.match((noTls as { reason: string }).reason, /does not support TLS/);
  assert.ok(!JSON.stringify([untrusted, noTls]).includes("hunter2"));
  // Without the flag nothing is contacted at all.
  const refused = await getDb({ MOTHERSHIP_DATABASE_URL: url(tlsPort) });
  assert.equal(refused.connected, false);
  assert.match((refused as { reason: string }).reason, /Nothing was contacted/);
});

test("app wiring: PGlite is refused on Vercel, where there is no persistent disk", async () => {
  const status = await getDb({ VERCEL: "1", MOTHERSHIP_DATABASE_URL: "pglite://memory" });
  assert.equal(status.connected, false);
  assert.match((status as { reason: string }).reason, /no persistent disk/);
  const local = await getDb({ MOTHERSHIP_DATABASE_URL: "pglite://memory" });
  assert.equal(local.connected, true);
});
