/**
 * Hosted-database migration command:  npm run db:migrate:remote -- --yes
 * Cody runs this on his own computer, once, after he has created his own hosted Postgres (see
 * docs/mothership-v2/HOSTING.md). The app itself never changes the hosted schema.
 *
 * It refuses to run unless ALL of these are true:
 *   - MOTHERSHIP_ALLOW_REMOTE_DB=1
 *   - MOTHERSHIP_DATABASE_URL is a postgres:// address (TLS required and verified)
 *   - you pass --yes (it is a real change to a real database)
 *   --dry-run connects, lists what is pending, and changes nothing (no --yes needed).
 * The address, user and password are never printed.
 */
import { describeConnection, readDbConfig } from "../src/lib/data/db-config.ts";
import { appliedMigrations, applyMigrations, loadMigrations } from "../src/lib/db/migrate.ts";
import { createRemoteExecutor } from "../src/lib/server/remote.ts";

const dryRun = process.argv.includes("--dry-run");
const yes = process.argv.includes("--yes");
const config = readDbConfig();

if (config.kind !== "postgres") {
  const why =
    config.kind === "refused" || config.kind === "invalid"
      ? config.reason
      : "Set MOTHERSHIP_ALLOW_REMOTE_DB=1 and MOTHERSHIP_DATABASE_URL=postgres://... first.";
  console.error(`Not running. ${why}`);
  process.exit(1);
}
if (!dryRun && !yes) {
  console.error(`This changes the database at ${describeConnection(config.connection)}. Re-run with --yes to go ahead, or --dry-run to look first.`);
  process.exit(1);
}

const db = await createRemoteExecutor(config.connection);
try {
  const migrations = loadMigrations();
  console.log(`Connected to ${describeConnection(config.connection)} over verified TLS.`);
  if (dryRun) {
    const done = await appliedMigrations(db);
    for (const m of migrations) console.log(`${done.has(m.id) ? "applied " : "pending "} ${m.id}`);
  } else {
    const result = await applyMigrations(db, migrations);
    console.log(`Applied: ${result.applied.join(", ") || "none"}`);
    console.log(`Already applied: ${result.skipped.length}`);
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  await db.close();
}
