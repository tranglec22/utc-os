/**
 * Where the app's database lives. Pure parsing, no I/O, so it is easy to test.
 *
 *   MOTHERSHIP_DATABASE_URL=pglite://memory            throwaway, gone when the server stops (tests)
 *   MOTHERSHIP_DATABASE_URL=pglite:.data/pglite-app    a local folder (gitignored)
 *   MOTHERSHIP_DATABASE_URL=postgres://...             a hosted Postgres (for example Neon).
 *                                                      REFUSED unless MOTHERSHIP_ALLOW_REMOTE_DB=1,
 *                                                      and the connection always requires verified TLS.
 *
 * Nothing in this file opens a connection.
 */

export const DB_ENV = {
  url: "MOTHERSHIP_DATABASE_URL",
  allowRemote: "MOTHERSHIP_ALLOW_REMOTE_DB",
} as const;

export type PgConnection = {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
};

export type DbConfig =
  | { kind: "none" }
  | { kind: "pglite-memory" }
  | { kind: "pglite-dir"; dir: string }
  | { kind: "postgres"; connection: PgConnection }
  | { kind: "refused"; reason: string }
  | { kind: "invalid"; reason: string };

const PLACEHOLDER = /(example\.com|replace-with|changeme|placeholder|your-database|your-password|<[a-z-]+>|user:password@|@host[\/:?]|\/dbname)/i;
const POSTGRES_URL = /^postgres(ql)?:\/\//i;
const OTHER_REMOTE = /^(mysql|mongodb|redis|https?|wss?):/i;

/** Parse a postgres:// URL. Error text never repeats the URL, which may hold a password. */
export function parsePostgresUrl(raw: string): { ok: true; connection: PgConnection } | { ok: false; reason: string } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: `${DB_ENV.url} is not a valid postgres:// address.` };
  }
  const host = url.hostname;
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  const user = decodeURIComponent(url.username);
  if (!host || host.startsWith("/")) return { ok: false, reason: "The database address needs a host name (Unix sockets are not allowed)." };
  if (!user) return { ok: false, reason: "The database address needs a user name." };
  if (!database) return { ok: false, reason: "The database address needs a database name." };
  // TLS is always required and always verified. Anything that asks for less is refused.
  const sslmode = (url.searchParams.get("sslmode") ?? "require").toLowerCase();
  if (!["require", "verify-ca", "verify-full"].includes(sslmode)) {
    return { ok: false, reason: "The database address asks for no or unverified TLS. TLS is required, so it was refused." };
  }
  if (url.searchParams.has("host") || url.searchParams.has("hostaddr") || url.searchParams.has("sslrootcert")) {
    return { ok: false, reason: "Extra host or certificate options in the database address are not allowed." };
  }
  const port = url.port ? Number(url.port) : 5432;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { ok: false, reason: "The database address has a bad port." };
  return { ok: true, connection: { host, port, user, password: decodeURIComponent(url.password), database } };
}

export function readDbConfig(env: Record<string, string | undefined> = process.env): DbConfig {
  const raw = (env[DB_ENV.url] ?? "").trim();
  if (!raw) return { kind: "none" };
  if (PLACEHOLDER.test(raw)) return { kind: "none" };

  if (POSTGRES_URL.test(raw)) {
    if (env[DB_ENV.allowRemote] !== "1") {
      return {
        kind: "refused",
        reason: `A hosted database address was given, but hosted databases are off. They need ${DB_ENV.allowRemote}=1, which only Cody sets. Nothing was contacted.`,
      };
    }
    const parsed = parsePostgresUrl(raw);
    if (!parsed.ok) return { kind: "refused", reason: `${parsed.reason} Nothing was contacted.` };
    return { kind: "postgres", connection: parsed.connection };
  }
  if (OTHER_REMOTE.test(raw)) {
    return { kind: "refused", reason: "Only a local PGlite database or a Postgres database is supported. Nothing was contacted." };
  }

  if (!/^pglite:/i.test(raw)) {
    return { kind: "invalid", reason: `${DB_ENV.url} must start with pglite: (local) or postgres:// (hosted, needs ${DB_ENV.allowRemote}=1).` };
  }
  const rest = raw.replace(/^pglite:/i, "").replace(/^\/\//, "");
  if (rest === "" || rest === "memory") return { kind: "pglite-memory" };
  if (/[\0]/.test(rest) || rest.split(/[\\/]/).includes("..")) {
    return { kind: "invalid", reason: `${DB_ENV.url} folder may not contain "..".` };
  }
  return { kind: "pglite-dir", dir: rest };
}

/** A short description that is safe to show: host and database name, never the user or password. */
export function describeConnection(c: PgConnection): string {
  return `${c.host}:${c.port}/${c.database}`;
}
