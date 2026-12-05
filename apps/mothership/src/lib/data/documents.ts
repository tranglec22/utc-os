import { BACKUP_FORMAT, BACKUP_VERSION, DATA_KEY_SUFFIXES, LEGACY_PREFIX, collectImportEntries } from "../backup.ts";
import { appendAudit, inWorkspace, type Queryable, type Runner } from "./tx.ts";

/** Only the UTC.OS shell data keys can be stored. Credential keys are not in this list, ever. */
export const DOCUMENT_KEYS: readonly string[] = DATA_KEY_SUFFIXES;
export const MAX_DOCUMENT_BYTES = 256 * 1024;

export type DocumentRecord = { key: string; value: unknown; version: number; updatedAt: string };

export class DataError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function isDocumentKey(key: string): boolean {
  return DOCUMENT_KEYS.includes(key);
}

function assertKey(key: string) {
  if (!isDocumentKey(key)) throw new DataError(404, "unknown-document", "That document name is not allowed.");
}

function assertSize(value: unknown) {
  const text = JSON.stringify(value);
  if (text === undefined) throw new DataError(400, "bad-value", "Value must be JSON.");
  if (Buffer.byteLength(text) > MAX_DOCUMENT_BYTES) {
    throw new DataError(413, "too-large", "That document is too large to store.");
  }
}

type Row = { key: string; value: unknown; version: number; updated_at: string | Date };
const toRecord = (r: Row): DocumentRecord => ({
  key: r.key,
  value: r.value,
  version: r.version,
  updatedAt: new Date(r.updated_at).toISOString(),
});

export async function getDocument(db: Runner, ws: string, key: string): Promise<DocumentRecord | null> {
  assertKey(key);
  return inWorkspace(db, ws, async (tx) => {
    const { rows } = await tx.query<Row>("SELECT key, value, version, updated_at FROM room_documents WHERE key = $1", [key]);
    return rows[0] ? toRecord(rows[0]) : null;
  });
}

async function upsert(
  tx: Queryable,
  ws: string,
  key: string,
  value: unknown,
  source: "app" | "shell-backup-import" | "device-copy",
  expectedVersion: number | null | undefined,
): Promise<DocumentRecord> {
  const { rows: existing } = await tx.query<{ version: number }>("SELECT version FROM room_documents WHERE key = $1", [key]);
  const current = existing[0]?.version ?? 0;
  if (expectedVersion !== undefined && expectedVersion !== null && expectedVersion !== current) {
    throw new DataError(409, "version-conflict", "This changed somewhere else. Reload and try again.");
  }
  const { rows } = await tx.query<Row>(
    `INSERT INTO room_documents (workspace_id, key, value, source)
     VALUES ($1, $2, $3::jsonb, $4)
     ON CONFLICT (workspace_id, key)
     DO UPDATE SET value = EXCLUDED.value, version = room_documents.version + 1, source = EXCLUDED.source
     RETURNING key, value, version, updated_at`,
    [ws, key, JSON.stringify(value), source],
  );
  return toRecord(rows[0]);
}

export async function putDocument(
  db: Runner,
  ws: string,
  actor: string,
  key: string,
  value: unknown,
  opts: { expectedVersion?: number | null; source?: "app" | "device-copy" } = {},
): Promise<DocumentRecord> {
  assertKey(key);
  assertSize(value);
  return inWorkspace(db, ws, async (tx) => {
    const record = await upsert(tx, ws, key, value, opts.source ?? "app", opts.expectedVersion);
    // The audit log records that a write happened and how big it was, never the content.
    await appendAudit(tx, ws, {
      actor,
      action: "room_document.write",
      targetType: "room_document",
      targetId: key,
      details: { version: record.version, bytes: Buffer.byteLength(JSON.stringify(value)), source: opts.source ?? "app" },
    });
    return record;
  });
}

/** Import a UTC.OS shell backup into the database. Credentials are filtered by collectImportEntries. */
export async function importBackup(
  db: Runner,
  ws: string,
  actor: string,
  payload: unknown,
): Promise<{ imported: number; keys: string[] }> {
  const collected = collectImportEntries(payload);
  if (!collected.ok) {
    throw new DataError(400, collected.reason === "bad-format" ? "bad-format" : "empty-backup", "Not a usable UTC.OS shell backup.");
  }
  const keysObj = (payload as { keys: Record<string, string> }).keys;
  const items: { key: string; value: unknown }[] = [];
  for (const legacyKey of collected.entries) {
    const key = legacyKey.slice(LEGACY_PREFIX.length);
    if (!isDocumentKey(key)) continue; // unknown shell keys are skipped, not stored
    const value = JSON.parse(keysObj[legacyKey]) as unknown;
    assertSize(value);
    items.push({ key, value });
  }
  if (!items.length) throw new DataError(400, "empty-backup", "The backup had no data this app can store.");
  return inWorkspace(db, ws, async (tx) => {
    for (const item of items) await upsert(tx, ws, item.key, item.value, "shell-backup-import", null);
    await appendAudit(tx, ws, {
      actor,
      action: "backup.import",
      targetType: "room_document",
      details: { keys: items.map((i) => i.key), count: items.length },
    });
    return { imported: items.length, keys: items.map((i) => i.key) };
  });
}

/** Rebuild a utcos-shell-backup file from what is in the database. Reading is not audited. */
export async function exportBackup(db: Runner, ws: string): Promise<{
  format: string;
  version: number;
  note: string;
  exportedAt: string;
  keys: Record<string, string>;
}> {
  const keys = await inWorkspace(db, ws, async (tx) => {
    const { rows } = await tx.query<Row>("SELECT key, value, version, updated_at FROM room_documents ORDER BY key");
    const out: Record<string, string> = {};
    for (const row of rows) if (isDocumentKey(row.key)) out[LEGACY_PREFIX + row.key] = JSON.stringify(row.value);
    return out;
  });
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    note: "Exported from the UTC.OS Mothership database (experimental). Credentials are never included.",
    exportedAt: new Date().toISOString(),
    keys,
  };
}
