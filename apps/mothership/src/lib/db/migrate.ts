import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Minimal, dependency-free SQL migration runner.
 * Works with anything that can run SQL text (PGlite locally; a real Postgres client later).
 * Each file runs in its own transaction and is recorded with a SHA-256 checksum.
 * An already-applied file whose contents changed is refused, never silently re-run.
 */

export type SqlExecutor = {
  exec(sql: string): Promise<unknown>;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
};

export type Migration = { id: string; sql: string; checksum: string };

const FILE_PATTERN = /^\d{4}_[a-z0-9_]+\.sql$/;

export function migrationsDir(): string {
  // Built from path pieces (not a literal URL) so the Next bundler does not try to trace the folder.
  return join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "db", "migrations");
}

export function loadMigrations(dir = migrationsDir()): Migration[] {
  return readdirSync(/* turbopackIgnore: true */ dir)
    .filter((name) => FILE_PATTERN.test(name))
    .sort()
    .map((name) => {
      const sql = readFileSync(/* turbopackIgnore: true */ join(dir, name), "utf8");
      return { id: name.replace(/\.sql$/, ""), sql, checksum: createHash("sha256").update(sql).digest("hex") };
    });
}

export async function appliedMigrations(db: SqlExecutor): Promise<Map<string, string>> {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id TEXT PRIMARY KEY,
    checksum TEXT NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  const { rows } = await db.query<{ id: string; checksum: string }>("SELECT id, checksum FROM schema_migrations ORDER BY id");
  return new Map(rows.map((row) => [row.id, row.checksum]));
}

export async function applyMigrations(
  db: SqlExecutor,
  migrations: Migration[] = loadMigrations(),
): Promise<{ applied: string[]; skipped: string[] }> {
  const done = await appliedMigrations(db);
  const applied: string[] = [];
  const skipped: string[] = [];

  for (const migration of migrations) {
    const previous = done.get(migration.id);
    if (previous) {
      if (previous !== migration.checksum) {
        throw new Error(
          `Migration ${migration.id} was already applied with different contents. Add a new migration instead of editing an applied one.`,
        );
      }
      skipped.push(migration.id);
      continue;
    }
    await db.exec("BEGIN");
    try {
      await db.exec(migration.sql);
      await db.query("INSERT INTO schema_migrations (id, checksum) VALUES ($1, $2)", [migration.id, migration.checksum]);
      await db.exec("COMMIT");
      applied.push(migration.id);
    } catch (error) {
      await db.exec("ROLLBACK");
      throw new Error(`Migration ${migration.id} failed and was rolled back: ${(error as Error).message}`);
    }
  }
  return { applied, skipped };
}
