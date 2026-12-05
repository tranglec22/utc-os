/**
 * Where the app's database lives. Pure parsing, no I/O, so it is easy to test.
 *
 *   MOTHERSHIP_DATABASE_URL=pglite://memory            throwaway, gone when the server stops (tests)
 *   MOTHERSHIP_DATABASE_URL=pglite:.data/pglite-app    a local folder (gitignored)
 *   MOTHERSHIP_DATABASE_URL=postgres://...             REFUSED. Remote databases are off.
 *
 * A remote URL is only even considered when MOTHERSHIP_ALLOW_REMOTE_DB=1, and the app has no
 * remote driver yet, so it still reports "not connected". Nothing here can reach a network.
 */

export const DB_ENV = {
  url: "MOTHERSHIP_DATABASE_URL",
  allowRemote: "MOTHERSHIP_ALLOW_REMOTE_DB",
} as const;

export type DbConfig =
  | { kind: "none" }
  | { kind: "pglite-memory" }
  | { kind: "pglite-dir"; dir: string }
  | { kind: "refused"; reason: string }
  | { kind: "invalid"; reason: string };

const PLACEHOLDER = /(example\.com|replace-with|changeme|placeholder|your-database)/i;

export function readDbConfig(env: Record<string, string | undefined> = process.env): DbConfig {
  const raw = (env[DB_ENV.url] ?? "").trim();
  if (!raw) return { kind: "none" };
  if (PLACEHOLDER.test(raw)) return { kind: "none" };

  if (/^(postgres|postgresql|mysql|mongodb|redis|https?|wss?):/i.test(raw)) {
    if (env[DB_ENV.allowRemote] === "1") {
      return {
        kind: "refused",
        reason:
          "A remote database URL was given and remote access is allowed, but this build has no remote database driver yet. Not connected.",
      };
    }
    return {
      kind: "refused",
      reason: `Remote database URLs are refused. This build only uses a local PGlite database. Remote use needs ${DB_ENV.allowRemote}=1, which only Cody sets, and a driver that does not exist yet.`,
    };
  }

  if (!/^pglite:/i.test(raw)) {
    return { kind: "invalid", reason: `${DB_ENV.url} must start with pglite: (local development database only).` };
  }
  const rest = raw.replace(/^pglite:/i, "").replace(/^\/\//, "");
  if (rest === "" || rest === "memory") return { kind: "pglite-memory" };
  if (/[\0]/.test(rest) || rest.split(/[\\/]/).includes("..")) {
    return { kind: "invalid", reason: `${DB_ENV.url} folder may not contain "..".` };
  }
  return { kind: "pglite-dir", dir: rest };
}
