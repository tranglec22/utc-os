import type { PgConnection } from "../data/db-config.ts";
import type { Queryable, Runner } from "../data/tx.ts";

/**
 * Remote Postgres driver (for example Neon). Only reached when MOTHERSHIP_ALLOW_REMOTE_DB=1 and a
 * postgres:// address are both set (see db-config.ts). Server-only.
 *
 * TLS is always on and always verified (rejectUnauthorized). There is no setting that turns it off.
 * The `ssl` argument exists only so tests can trust a throwaway local certificate; the app never passes it.
 */

import type { ClientConfig, PoolConfig } from "pg";

export type TlsOverride = { ca?: string | string[] };

function baseConfig(connection: PgConnection, tls?: TlsOverride): ClientConfig {
  return {
    host: connection.host,
    port: connection.port,
    user: connection.user,
    password: connection.password,
    database: connection.database,
    ssl: { rejectUnauthorized: true, servername: connection.host, ...(tls?.ca ? { ca: tls.ca } : {}) },
    connectionTimeoutMillis: 8000,
    statement_timeout: 15000,
    application_name: "utcos-mothership",
  };
}

export type RemoteRunner = Runner & { ping(): Promise<void>; close(): Promise<void> };

/** A small pool that runs each unit of work as one transaction. Used by the API routes. */
export async function createRemoteRunner(
  connection: PgConnection,
  options: { tls?: TlsOverride; max?: number } = {},
): Promise<RemoteRunner> {
  const { Pool } = await import("pg");
  const config: PoolConfig = { ...baseConfig(connection, options.tls), max: options.max ?? 3, idleTimeoutMillis: 10000 };
  const pool = new Pool(config);
  // An idle client that errors must not crash the server process.
  pool.on("error", () => undefined);
  return {
    async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const tx: Queryable = {
          query: async <R,>(sql: string, params?: unknown[]) => ({ rows: (await client.query(sql, params as unknown[])).rows as R[] }),
          exec: async (sql: string) => client.query(sql),
        };
        const result = await fn(tx);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        try {
          await client.query("ROLLBACK");
        } catch {
          // The connection is already broken; releasing it below discards it.
        }
        throw error;
      } finally {
        client.release();
      }
    },
    async ping() {
      await pool.query("SELECT 1");
    },
    async close() {
      await pool.end();
    },
  };
}

/** One dedicated connection, for the migration command (BEGIN/COMMIT per file). */
export async function createRemoteExecutor(
  connection: PgConnection,
  options: { tls?: TlsOverride } = {},
): Promise<{
  exec(sql: string): Promise<unknown>;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
}> {
  const { Client } = await import("pg");
  const client = new Client(baseConfig(connection, options.tls));
  client.on("error", () => undefined);
  await client.connect();
  return {
    exec: (sql) => client.query(sql),
    query: async <T,>(sql: string, params?: unknown[]) => ({ rows: (await client.query(sql, params as unknown[])).rows as T[] }),
    close: () => client.end(),
  };
}

/** Is the database ready for the app? Schema current, and the restricted role usable. Reads only. */
export async function checkRemoteReady(
  runner: Runner,
  expectedMigrationIds: string[],
): Promise<{ ok: true; migrations: number } | { ok: false; reason: string }> {
  try {
    const applied = await runner.transaction(async (tx) => {
      const { rows } = await tx.query<{ id: string }>("SELECT id FROM schema_migrations ORDER BY id");
      return rows.map((r) => r.id);
    });
    const missing = expectedMigrationIds.filter((id) => !applied.includes(id));
    if (missing.length) {
      return {
        ok: false,
        reason: `The database is behind by ${missing.length} migration(s) (next: ${missing[0]}). Run npm run db:migrate:remote from your own computer first.`,
      };
    }
  } catch {
    return {
      ok: false,
      reason: "The database answered, but the app tables are not there yet. Run npm run db:migrate:remote from your own computer first.",
    };
  }
  try {
    await runner.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE mothership_app");
    });
  } catch {
    return {
      ok: false,
      reason: "The restricted app role mothership_app is not usable. As the database owner run: GRANT mothership_app TO <your app user>;",
    };
  }
  return { ok: true, migrations: expectedMigrationIds.length };
}
