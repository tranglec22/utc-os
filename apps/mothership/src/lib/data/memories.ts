import { DataError } from "./documents.ts";
import { appendAudit, inWorkspace, type Runner } from "./tx.ts";

export type MemoryRecord = {
  id: string;
  title: string;
  detail: string;
  bucket: string;
  createdAt: string;
};

type Row = { id: string; title: string; detail: string; bucket: string; created_at: string | Date };
const toRecord = (r: Row): MemoryRecord => ({
  id: r.id,
  title: r.title,
  detail: r.detail,
  bucket: r.bucket,
  createdAt: new Date(r.created_at).toISOString(),
});

const MAX_TITLE = 200;
const MAX_DETAIL = 20000;

function clean(input: { title?: unknown; detail?: unknown }) {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const detail = typeof input.detail === "string" ? input.detail.trim() : "";
  if (!title) throw new DataError(400, "title-required", "A memory needs a title.");
  if (title.length > MAX_TITLE) throw new DataError(400, "title-too-long", "That title is too long.");
  if (detail.length > MAX_DETAIL) throw new DataError(400, "detail-too-long", "That detail is too long.");
  // The legacy table requires detail to be non-null; an empty string is allowed.
  return { title, detail };
}

export async function listMemories(db: Runner, ws: string): Promise<MemoryRecord[]> {
  return inWorkspace(db, ws, async (tx) => {
    const { rows } = await tx.query<Row>(
      "SELECT id, title, detail, bucket, created_at FROM memories WHERE status = 'active' ORDER BY created_at DESC, id LIMIT 500",
    );
    return rows.map(toRecord);
  });
}

export async function createMemory(
  db: Runner,
  ws: string,
  actor: string,
  input: { title?: unknown; detail?: unknown },
): Promise<MemoryRecord> {
  const { title, detail } = clean(input);
  return inWorkspace(db, ws, async (tx) => {
    const { rows } = await tx.query<Row>(
      `INSERT INTO memories (workspace_id, title, detail, bucket, source, created_by)
       VALUES ($1, $2, $3, 'inbox', 'mothership', 'owner')
       RETURNING id, title, detail, bucket, created_at`,
      [ws, title, detail],
    );
    await appendAudit(tx, ws, {
      actor,
      action: "memory.create",
      targetType: "memory",
      targetId: rows[0].id,
      details: { titleLength: title.length, detailLength: detail.length },
    });
    return toRecord(rows[0]);
  });
}

export async function archiveMemory(db: Runner, ws: string, actor: string, id: string): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new DataError(400, "bad-id", "That memory id is not valid.");
  await inWorkspace(db, ws, async (tx) => {
    const { rows } = await tx.query<{ id: string }>(
      "UPDATE memories SET status = 'archived', updated_at = now() WHERE id = $1 AND status = 'active' RETURNING id",
      [id],
    );
    if (!rows.length) throw new DataError(404, "not-found", "No such memory.");
    await appendAudit(tx, ws, { actor, action: "memory.archive", targetType: "memory", targetId: id });
  });
}

/**
 * Copy memories saved on the device (shell shape: id, title, detail) into the database.
 * Safe to repeat: the device id is kept in `source`, so a second copy skips what is already there.
 */
export async function copyDeviceMemories(
  db: Runner,
  ws: string,
  actor: string,
  items: unknown,
): Promise<{ copied: number; skipped: number }> {
  if (!Array.isArray(items) || items.length > 500) {
    throw new DataError(400, "bad-items", "Send up to 500 memories.");
  }
  return inWorkspace(db, ws, async (tx) => {
    let copied = 0;
    let skipped = 0;
    for (const item of items) {
      const rec = (item ?? {}) as { id?: unknown; title?: unknown; detail?: unknown };
      const { title, detail } = clean(rec);
      const deviceId = typeof rec.id === "string" ? rec.id.slice(0, 80) : title;
      const source = `device-copy:${deviceId}`;
      const found = await tx.query("SELECT 1 FROM memories WHERE source = $1 LIMIT 1", [source]);
      if (found.rows.length) {
        skipped += 1;
        continue;
      }
      await tx.query(
        `INSERT INTO memories (workspace_id, title, detail, bucket, source, created_by)
         VALUES ($1, $2, $3, 'inbox', $4, 'owner')`,
        [ws, title, detail, source],
      );
      copied += 1;
    }
    await appendAudit(tx, ws, { actor, action: "memory.device_copy", targetType: "memory", details: { copied, skipped } });
    return { copied, skipped };
  });
}
