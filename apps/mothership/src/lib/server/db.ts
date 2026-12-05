import { mkdirSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { readDbConfig, type DbConfig } from "../data/db-config.ts";
import { applyMigrations, loadMigrations } from "../db/migrate.ts";
import type { Runner } from "../data/tx.ts";

/**
 * Server-only database handle. Never imported by client code.
 * Connects only to a local PGlite database. It never opens a network connection.
 */

export type DbStatus =
  | { connected: true; kind: "pglite-memory" | "pglite-dir"; migrations: number; db: Runner }
  | { connected: false; configured: boolean; reason: string };

type Cache = { key: string; promise: Promise<DbStatus> };
const globalCache = globalThis as unknown as { __mothershipDb?: Cache };

async function open(config: DbConfig): Promise<DbStatus> {
  if (config.kind === "none") {
    return { connected: false, configured: false, reason: "No database is configured on this server." };
  }
  if (config.kind === "refused" || config.kind === "invalid") {
    return { connected: false, configured: true, reason: config.reason };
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
    return { connected: true, kind: config.kind, migrations: rows[0].n, db: db as unknown as Runner };
  } catch (error) {
    return { connected: false, configured: true, reason: `The local database could not start: ${(error as Error).message}` };
  }
}

export function getDb(env: Record<string, string | undefined> = process.env): Promise<DbStatus> {
  const config = readDbConfig(env);
  const key = JSON.stringify(config);
  const cached = globalCache.__mothershipDb;
  if (cached && cached.key === key) return cached.promise;
  const promise = open(config);
  globalCache.__mothershipDb = { key, promise };
  return promise;
}
