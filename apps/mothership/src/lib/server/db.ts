import { mkdirSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { describeConnection, readDbConfig, type DbConfig } from "../data/db-config.ts";
import { checkRemoteReady, createRemoteRunner } from "./remote.ts";
import { applyMigrations, loadMigrations } from "../db/migrate.ts";
import type { Runner } from "../data/tx.ts";

/**
 * Server-only database handle. Never imported by client code.
 * Connects only to a local PGlite database. It never opens a network connection.
 */

export type DbStatus =
  | { connected: true; kind: "pglite-memory" | "pglite-dir" | "postgres"; migrations: number; db: Runner; detail: string }
  | { connected: false; configured: boolean; reason: string };

type Cache = { key: string; promise: Promise<DbStatus> };
const globalCache = globalThis as unknown as { __mothershipDb?: Cache };

async function open(config: DbConfig, env: Record<string, string | undefined>): Promise<DbStatus> {
  if (config.kind === "none") {
    return { connected: false, configured: false, reason: "No database is configured on this server." };
  }
  if (config.kind === "refused" || config.kind === "invalid") {
    return { connected: false, configured: true, reason: config.reason };
  }
  if (config.kind === "postgres") return openRemote(config);
  if (env.VERCEL) {
    return {
      connected: false,
      configured: true,
      reason:
        "PGlite is a local development database. Vercel has no persistent disk, so it would lose everything. Use a hosted Postgres address instead (see docs/mothership-v2/HOSTING.md).",
    };
  }
  try {
    const { PGlite } = await import("@electric-sql/pglite");
    let db;
    if (config.kind === "pglite-memory") {
      db = new PGlite();
    } else {
      const dir = isAbsolute(config.dir) ? config.dir : resolve(/* turbopackIgnore: true */ process.cwd(), config.dir);
      mkdirSync(dir, { recursive: true });
      db = new PGlite(dir);
    }
    await db.waitReady;
    const migrationDir = join(process.cwd(), "db", "migrations");
    await applyMigrations(db, loadMigrations(migrationDir));
    const { rows } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM schema_migrations");
    return {
      connected: true,
      kind: config.kind,
      migrations: rows[0].n,
      db: db as unknown as Runner,
      detail:
        config.kind === "pglite-memory"
          ? "Temporary local database. It is erased when the server stops."
          : "Local development database on this server.",
    };
  } catch (error) {
    return { connected: false, configured: true, reason: `The local database could not start: ${(error as Error).message}` };
  }
}

/**
 * Hosted Postgres. The app never changes the schema here: migrations are run on purpose, from
 * Cody's own computer, with `npm run db:migrate:remote`. The app only checks they are done.
 */
async function openRemote(config: Extract<DbConfig, { kind: "postgres" }>): Promise<DbStatus> {
  try {
    const runner = await createRemoteRunner(config.connection);
    await runner.ping();
    const expected = loadMigrations(join(/* turbopackIgnore: true */ process.cwd(), "db", "migrations")).map((m) => m.id);
    const ready = await checkRemoteReady(runner, expected);
    if (!ready.ok) {
      await runner.close();
      return { connected: false, configured: true, reason: ready.reason };
    }
    return {
      connected: true,
      kind: "postgres",
      migrations: ready.migrations,
      db: runner,
      detail: `Hosted Postgres at ${describeConnection(config.connection)}, over verified TLS.`,
    };
  } catch (error) {
    const code = (error as { code?: string }).code ?? "";
    const hint = /CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ERR_TLS/.test(code)
      ? "its TLS certificate could not be verified"
      : /does not support SSL/i.test((error as Error).message)
        ? "it does not support TLS, which is required"
        : /ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN/.test(code)
          ? "it could not be reached"
          : /password|authentication/i.test((error as Error).message)
            ? "the user name or password was not accepted"
            : "the connection failed";
    // The message names the cause in plain words and never repeats the address or password.
    return { connected: false, configured: true, reason: `The hosted database was not used: ${hint}.` };
  }
}

export function getDb(env: Record<string, string | undefined> = process.env): Promise<DbStatus> {
  const config = readDbConfig(env);
  const key = createHash("sha256").update(JSON.stringify([config, Boolean(env.VERCEL)])).digest("hex");
  const cached = globalCache.__mothershipDb;
  if (cached && cached.key === key) return cached.promise;
  const promise = open(config, env);
  globalCache.__mothershipDb = { key, promise };
  return promise;
}
