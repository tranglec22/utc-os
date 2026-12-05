import { DataError } from "./documents.ts";
import { slugify, validateCreate, validatePatch, type Entity, type EntityRecord, type Fields } from "./entities.ts";
import { appendAudit, inWorkspace, type Queryable, type Runner } from "./tx.ts";

/**
 * Server side of the record rooms. One table-driven module so every room follows the same rules:
 * workspace-scoped (app role + RLS), a revision check on updates (409 on a race), an audit row in the
 * same transaction as every write, and an idempotent "copy from this device".
 */

type Raw = { raw: string };
type Value = string | number | boolean | null | Raw | unknown[] | Record<string, unknown>;

type Spec = {
  table: string;
  audit: string;
  select: string;
  orderBy: string;
  /** SQL expression that changes whenever the row changes. Compared on update. */
  rev: string;
  refColumn: "device_ref" | "source_ref";
  refValue: (deviceId: string) => string;
  insert: (f: Fields) => Record<string, Value>;
  update: (f: Fields, actor: string) => Record<string, Value>;
  /** Extra condition an update must meet (for example: only a pending approval can be decided). */
  updateWhere?: string;
  /** Records that can never be deleted (approvals keep their history). */
  noDelete?: boolean;
  /** Slug must be unique across versions (workflows, skills). */
  uniqueSlug?: boolean;
  /** Which device items may be copied. Decided approvals are never imported as decisions. */
  copyable?: (item: Record<string, unknown>) => boolean;
};

const REV_TS = "(extract(epoch from updated_at) * 1000000)::bigint::text";
const isRaw = (v: unknown): v is Raw => typeof v === "object" && v !== null && "raw" in v && Object.keys(v).length === 1;

const SPECS: Record<Entity, Spec> = {
  tasks: {
    table: "tasks",
    audit: "task",
    select: `id, title, coalesce(detail, '') AS detail, status, priority::int AS priority,
      assignee_slug AS "assigneeSlug", created_at AS "createdAt", ${REV_TS} AS rev`,
    orderBy: "created_at DESC, id",
    rev: REV_TS,
    refColumn: "device_ref",
    refValue: (id) => id,
    insert: (f) => ({
      title: f.title as string,
      detail: f.detail as string,
      status: f.status as string,
      priority: f.priority as number,
      assignee_slug: f.assigneeSlug as string | null,
      completed_at: f.status === "done" ? { raw: "now()" } : null,
    }),
    update: (f) => {
      const out: Record<string, Value> = { updated_at: { raw: "now()" } };
      if ("title" in f) out.title = f.title as string;
      if ("detail" in f) out.detail = f.detail as string;
      if ("priority" in f) out.priority = f.priority as number;
      if ("assigneeSlug" in f) out.assignee_slug = f.assigneeSlug as string | null;
      if ("status" in f) {
        out.status = f.status as string;
        out.completed_at = f.status === "done" ? { raw: "now()" } : null;
      }
      return out;
    },
  },
  missions: {
    table: "missions",
    audit: "mission",
    select: `id, title, coalesce(objective, '') AS objective, status, lead_agent_slug AS "leadAgentSlug",
      created_at AS "createdAt", ${REV_TS} AS rev`,
    orderBy: "created_at DESC, id",
    rev: REV_TS,
    refColumn: "device_ref",
    refValue: (id) => id,
    insert: (f) => ({
      title: f.title as string,
      objective: f.objective as string,
      status: f.status as string,
      lead_agent_slug: f.leadAgentSlug as string | null,
    }),
    update: (f) => {
      const out: Record<string, Value> = { updated_at: { raw: "now()" } };
      if ("title" in f) out.title = f.title as string;
      if ("objective" in f) out.objective = f.objective as string;
      if ("status" in f) out.status = f.status as string;
      if ("leadAgentSlug" in f) out.lead_agent_slug = f.leadAgentSlug as string | null;
      return out;
    },
  },
  inbox: {
    table: "ingestion_inbox",
    audit: "inbox",
    // The inbox table has no updated_at, so its status is the revision: a decision made elsewhere is a 409.
    select: `id, coalesce(payload ->> 'title', '') AS title, coalesce(payload ->> 'text', '') AS text,
      source_type AS "sourceType", status, coalesce(notes, '') AS notes, received_at AS "createdAt",
      status || ':' || coalesce(notes, '') AS rev`,
    orderBy: "received_at DESC, id",
    rev: "status || ':' || coalesce(notes, '')",
    refColumn: "source_ref",
    refValue: (id) => `device-copy:${id}`,
    insert: (f) => ({
      source_type: "manual",
      payload: { title: f.title as string, text: f.text as string },
      status: f.status as string,
      notes: f.notes as string,
      processed_at: f.status === "processed" || f.status === "rejected" ? { raw: "now()" } : null,
    }),
    update: (f) => {
      const out: Record<string, Value> = {};
      if ("notes" in f) out.notes = f.notes as string;
      if ("status" in f) {
        out.status = f.status as string;
        out.processed_at = f.status === "processed" || f.status === "rejected" ? { raw: "now()" } : null;
      }
      return out;
    },
  },
  workflows: {
    table: "workflows",
    audit: "workflow",
    select: `id, name, slug, coalesce(definition -> 'steps', '[]'::jsonb) AS steps, version, enabled,
      created_at AS "createdAt", ${REV_TS} AS rev`,
    orderBy: "created_at DESC, id",
    rev: REV_TS,
    refColumn: "device_ref",
    refValue: (id) => id,
    uniqueSlug: true,
    // Workflows are saved as drafts. Nothing can run them yet, so `enabled` is never turned on here.
    insert: (f) => ({
      slug: slugify(f.name as string),
      name: f.name as string,
      definition: { steps: f.steps as string[] },
      enabled: false,
    }),
    update: (f) => {
      const out: Record<string, Value> = { updated_at: { raw: "now()" } };
      if ("name" in f) out.name = f.name as string;
      if ("steps" in f) {
        out.definition = { steps: f.steps as string[] };
        out.version = { raw: "version + 1" };
      }
      return out;
    },
  },
  approvals: {
    table: "approvals",
    audit: "approval",
    // Only pending requests can change, and then only once, so the status is the revision.
    select: `id, subject_type AS "subjectType", summary, coalesce(payload ->> 'detail', '') AS detail,
      requested_by_slug AS "requestedBySlug", status, decided_by AS "decidedBy", decided_at AS "decidedAt",
      coalesce(reason, '') AS reason, created_at AS "createdAt", status AS rev`,
    orderBy: "created_at DESC, id",
    rev: "status",
    refColumn: "device_ref",
    refValue: (id) => id,
    updateWhere: "status = 'pending'",
    noDelete: true,
    // A decision made on a device is not a decision in the database: only pending requests are copied.
    copyable: (item) => item.status === undefined || item.status === "pending",
    insert: (f) => ({
      subject_type: f.subjectType as string,
      subject_id: { raw: "gen_random_uuid()::text" },
      summary: f.summary as string,
      requested_by_slug: f.requestedBySlug as string | null,
      payload: { detail: f.detail as string },
      status: "pending",
    }),
    update: (f, actor) => {
      const status = f.status as string;
      const out: Record<string, Value> = { status, decided_at: { raw: "now()" } };
      if ("reason" in f) out.reason = f.reason as string;
      // Who decided is the signed-in owner. Cancelling a request is not an approval decision.
      if (status === "approved" || status === "rejected") out.decided_by = actor;
      return out;
    },
  },
  skills: {
    table: "skills",
    audit: "skill",
    select: `id, name, slug, coalesce(description, '') AS description,
      coalesce(definition ->> 'instructions', '') AS instructions, version, enabled,
      created_at AS "createdAt", ${REV_TS} AS rev`,
    orderBy: "created_at DESC, id",
    rev: REV_TS,
    refColumn: "device_ref",
    refValue: (id) => id,
    uniqueSlug: true,
    // Skills are saved as drafts. Nothing can execute them yet, so `enabled` is never turned on here.
    insert: (f) => ({
      slug: slugify(f.name as string),
      name: f.name as string,
      description: f.description as string,
      definition: { instructions: f.instructions as string },
      enabled: false,
    }),
    update: (f) => {
      const out: Record<string, Value> = { updated_at: { raw: "now()" } };
      if ("name" in f) out.name = f.name as string;
      if ("description" in f) out.description = f.description as string;
      if ("instructions" in f) {
        out.definition = { instructions: f.instructions as string };
        out.version = { raw: "version + 1" };
      }
      return out;
    },
  },
  watchers: {
    table: "watchers",
    audit: "watcher",
    select: `id, kind, name, target, cadence, notes, enabled, last_run_at AS "lastRunAt",
      created_at AS "createdAt", ${REV_TS} AS rev`,
    orderBy: "created_at DESC, id",
    rev: REV_TS,
    refColumn: "device_ref",
    refValue: (id) => id,
    // The list says what to watch. `enabled` is never set here: only a real background run could earn it.
    insert: (f) => ({
      kind: f.kind as string,
      name: f.name as string,
      target: f.target as string,
      cadence: f.cadence as string,
      notes: f.notes as string,
      enabled: false,
    }),
    update: (f) => {
      const out: Record<string, Value> = { updated_at: { raw: "now()" } };
      for (const key of ["name", "target", "cadence", "notes"]) if (key in f) out[key] = f[key] as string;
      return out;
    },
  },
  files: {
    table: "files",
    audit: "file",
    select: `id, name, coalesce(mime_type, '') AS "mimeType", size_bytes::float8 AS "sizeBytes",
      storage_provider AS "storageProvider", external_ref AS "externalRef", sensitivity,
      created_at AS "createdAt", ${REV_TS} AS rev`,
    orderBy: "created_at DESC, id",
    rev: REV_TS,
    refColumn: "device_ref",
    refValue: (id) => id,
    insert: (f) => ({
      name: f.name as string,
      mime_type: (f.mimeType as string) || null,
      size_bytes: f.sizeBytes as number | null,
      storage_provider: f.storageProvider as string,
      external_ref: f.externalRef as string | null,
      sensitivity: f.sensitivity as string,
    }),
    update: (f) => {
      const out: Record<string, Value> = { updated_at: { raw: "now()" } };
      if ("name" in f) out.name = f.name as string;
      if ("sensitivity" in f) out.sensitivity = f.sensitivity as string;
      return out;
    },
  },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function assertId(id: string) {
  if (!UUID.test(id)) throw new DataError(400, "bad-id", "That id is not valid.");
}

function bindValues(values: Record<string, Value>, startAt = 1) {
  const params: unknown[] = [];
  const parts = Object.entries(values).map(([column, value]) => {
    if (isRaw(value)) return { column, expr: value.raw };
    params.push(value !== null && typeof value === "object" ? JSON.stringify(value) : value);
    const n = startAt + params.length - 1;
    return { column, expr: value !== null && typeof value === "object" ? `$${n}::jsonb` : `$${n}` };
  });
  return { parts, params };
}

type Row = Record<string, unknown>;
function toRecord(row: Row): EntityRecord {
  const out: Row = { ...row };
  for (const key of Object.keys(out)) if (out[key] instanceof Date) out[key] = (out[key] as Date).toISOString();
  if (typeof out.createdAt === "string") out.createdAt = new Date(out.createdAt).toISOString();
  if (typeof out.sizeBytes === "string") out.sizeBytes = Number(out.sizeBytes);
  return out as unknown as EntityRecord;
}

export async function listRecords(db: Runner, ws: string, entity: Entity): Promise<EntityRecord[]> {
  const spec = SPECS[entity];
  return inWorkspace(db, ws, async (tx) => {
    const { rows } = await tx.query<Row>(`SELECT ${spec.select} FROM ${spec.table} ORDER BY ${spec.orderBy} LIMIT 500`);
    return rows.map(toRecord);
  });
}

async function insertOne(tx: Queryable, ws: string, spec: Spec, fields: Fields, ref?: string): Promise<EntityRecord> {
  if (spec.uniqueSlug) {
    // The tables only make (slug, version) unique. The app treats a slug as one item whatever its version.
    const taken = await tx.query(`SELECT 1 FROM ${spec.table} WHERE slug = $1 LIMIT 1`, [slugify(fields.name as string)]);
    if (taken.rows.length) throw new DataError(409, "name-taken", "Something with that name already exists.");
  }
  const values: Record<string, Value> = { workspace_id: ws, ...spec.insert(fields) };
  if (ref) values[spec.refColumn] = spec.refValue(ref);
  const { parts, params } = bindValues(values);
  const { rows } = await tx.query<Row>(
    `INSERT INTO ${spec.table} (${parts.map((p) => p.column).join(", ")})
     VALUES (${parts.map((p) => p.expr).join(", ")})
     RETURNING ${spec.select}`,
    params,
  );
  return toRecord(rows[0]);
}

function isUniqueViolation(error: unknown): boolean {
  const e = error as { code?: string; message?: string };
  return e?.code === "23505" || /duplicate key|unique constraint/i.test(e?.message ?? "");
}

export async function createRecord(db: Runner, ws: string, actor: string, entity: Entity, input: unknown): Promise<EntityRecord> {
  const spec = SPECS[entity];
  const fields = validateCreate(entity, input);
  return inWorkspace(db, ws, async (tx) => {
    let record: EntityRecord;
    try {
      record = await insertOne(tx, ws, spec, fields);
    } catch (error) {
      if (spec.uniqueSlug && isUniqueViolation(error)) {
        throw new DataError(409, "name-taken", "Something with that name already exists.");
      }
      throw error;
    }
    await appendAudit(tx, ws, {
      actor,
      action: `${spec.audit}.create`,
      targetType: spec.audit,
      targetId: record.id,
      details: auditDetails(fields),
    });
    return record;
  });
}

/** What the audit row keeps: which fields, sizes, and enum values. Never the free text. */
function auditDetails(fields: Fields): Record<string, unknown> {
  const details: Record<string, unknown> = { fields: Object.keys(fields).filter((k) => !k.startsWith("__")) };
  for (const key of ["status", "priority", "assigneeSlug", "leadAgentSlug", "storageProvider", "sensitivity", "subjectType", "requestedBySlug", "kind", "cadence"]) {
    if (key in fields) details[key] = fields[key];
  }
  return details;
}

export async function updateRecord(
  db: Runner,
  ws: string,
  actor: string,
  entity: Entity,
  id: string,
  input: unknown,
  expectedRev: unknown,
): Promise<EntityRecord> {
  assertId(id);
  if (typeof expectedRev !== "string" || !expectedRev) {
    throw new DataError(400, "rev-required", "Send the rev you last saw so a race can be detected.");
  }
  const spec = SPECS[entity];
  const fields = validatePatch(entity, input);
  return inWorkspace(db, ws, async (tx) => {
    const values = spec.update(fields, actor);
    const { parts, params } = bindValues(values, 3);
    const { rows } = await tx.query<Row>(
      `UPDATE ${spec.table} SET ${parts.map((p) => `${p.column} = ${p.expr}`).join(", ")}
       WHERE id = $1 AND (${spec.rev}) = $2${spec.updateWhere ? ` AND ${spec.updateWhere}` : ""}
       RETURNING ${spec.select}`,
      [id, expectedRev, ...params],
    );
    if (!rows.length) {
      const exists = await tx.query(`SELECT 1 FROM ${spec.table} WHERE id = $1`, [id]);
      if (exists.rows.length) {
        throw new DataError(
          409,
          "version-conflict",
          spec.updateWhere
            ? "This was already decided, or changed somewhere else. A decision is final. Reload to see it."
            : "This changed somewhere else. Reload and try again.",
        );
      }
      throw new DataError(404, "not-found", "No such record.");
    }
    await appendAudit(tx, ws, {
      actor,
      action: `${spec.audit}.update`,
      targetType: spec.audit,
      targetId: id,
      details: auditDetails(fields),
    });
    return toRecord(rows[0]);
  });
}

export async function deleteRecord(db: Runner, ws: string, actor: string, entity: Entity, id: string): Promise<void> {
  assertId(id);
  const spec = SPECS[entity];
  if (spec.noDelete) throw new DataError(403, "not-deletable", "These records are kept for the audit trail and cannot be deleted.");
  await inWorkspace(db, ws, async (tx) => {
    const { rows } = await tx.query<{ id: string }>(`DELETE FROM ${spec.table} WHERE id = $1 RETURNING id`, [id]);
    if (!rows.length) throw new DataError(404, "not-found", "No such record.");
    await appendAudit(tx, ws, { actor, action: `${spec.audit}.delete`, targetType: spec.audit, targetId: id });
  });
}

/** Copy records saved on the device. Safe to repeat: the device id is kept, so a second copy skips it. */
export async function copyDeviceRecords(
  db: Runner,
  ws: string,
  actor: string,
  entity: Entity,
  items: unknown,
): Promise<{ copied: number; skipped: number }> {
  if (!Array.isArray(items) || items.length > 200) throw new DataError(400, "bad-items", "Send up to 200 records.");
  const spec = SPECS[entity];
  // Validate everything first so a bad item changes nothing.
  const eligible = items.filter((item) => !spec.copyable || spec.copyable((item ?? {}) as Record<string, unknown>));
  const ineligible = items.length - eligible.length;
  const prepared = eligible.map((item) => {
    const rec = (item ?? {}) as Record<string, unknown>;
    const id = typeof rec.id === "string" && rec.id ? rec.id.slice(0, 80) : null;
    if (!id) throw new DataError(400, "id-required", "Each device record needs an id.");
    // Device-only fields (id, rev, createdAt) are dropped by validateCreate.
    return { id, fields: validateCreate(entity, rec) };
  });
  return inWorkspace(db, ws, async (tx) => {
    let copied = 0;
    let skipped = ineligible;
    for (const { id, fields } of prepared) {
      const found = await tx.query(`SELECT 1 FROM ${spec.table} WHERE ${spec.refColumn} = $1 LIMIT 1`, [spec.refValue(id)]);
      if (found.rows.length) {
        skipped += 1;
        continue;
      }
      try {
        await insertOne(tx, ws, spec, fields, id);
      } catch (error) {
        if (spec.uniqueSlug && isUniqueViolation(error)) {
          throw new DataError(409, "name-taken", "Something with the same name is already in the database.");
        }
        throw error;
      }
      copied += 1;
    }
    await appendAudit(tx, ws, { actor, action: `${spec.audit}.device_copy`, targetType: spec.audit, details: { copied, skipped } });
    return { copied, skipped };
  });
}
