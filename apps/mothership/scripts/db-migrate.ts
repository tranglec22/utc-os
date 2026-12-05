/**
 * Dev-only migration command:  npm run db:migrate
 * Applies db/migrations/*.sql to a LOCAL PGlite folder (default .data/pglite-dev, gitignored).
 * It has no way to connect to a remote or production database, on purpose.
 *   npm run db:migrate -- --dry-run   lists what would run, changes nothing.
 */
import { mkdirSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { appliedMigrations, applyMigrations, loadMigrations } from "../src/lib/db/migrate.ts";

const dryRun = process.argv.includes("--dry-run");
const rawDir = process.env.MOTHERSHIP_DEV_DB_DIR || ".data/pglite-dev";
if (/^[a-z]+:\/\//i.test(rawDir)) {
  console.error("MOTHERSHIP_DEV_DB_DIR must be a local folder, not a URL. Refusing.");
  process.exit(1);
}
const dir = isAbsolute(rawDir) ? rawDir : resolve(process.cwd(), rawDir);
mkdirSync(dir, { recursive: true });

const db = new PGlite(dir);
try {
  const migrations = loadMigrations();
  if (dryRun) {
    const done = await appliedMigrations(db);
    for (const m of migrations) console.log(`${done.has(m.id) ? "applied " : "pending "} ${m.id}`);
  } else {
    const result = await applyMigrations(db, migrations);
    console.log(`Local dev database: ${dir}`);
    console.log(`Applied: ${result.applied.join(", ") || "none"}`);
    console.log(`Already applied: ${result.skipped.length}`);
  }
} finally {
  await db.close();
}
