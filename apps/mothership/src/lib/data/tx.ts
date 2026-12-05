/**
 * Workspace-scoped database access. Every read and write runs in one transaction as the
 * least-privileged `mothership_app` role with `app.workspace_id` set, so the row-level
 * security from migration 0009 applies. If the role is missing the call fails closed.
 */

export type Queryable = {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  exec(sql: string): Promise<unknown>;
};

export type Runner = {
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
};

/** The one workspace this build uses. Created by migration 0001. */
export const DEFAULT_WORKSPACE_ID = "00000000-0000-4000-8000-000000000001";

export async function inWorkspace<T>(
  db: Runner,
  workspaceId: string,
  fn: (tx: Queryable) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE mothership_app");
    await tx.query("SELECT set_config('app.workspace_id', $1, true)", [workspaceId]);
    return fn(tx);
  });
}

export type AuditEntry = {
  actor: string;
  action: string;
  targetType: string;
  targetId?: string;
  details?: Record<string, unknown>;
};

/** Appends to the append-only audit log inside the same transaction as the write it records. */
export async function appendAudit(tx: Queryable, workspaceId: string, entry: AuditEntry): Promise<void> {
  await tx.query(
    `INSERT INTO audit_records (workspace_id, actor_type, actor_id, action, target_type, target_id, details)
     VALUES ($1, 'owner', $2, $3, $4, $5, $6::jsonb)`,
    [workspaceId, entry.actor, entry.action, entry.targetType, entry.targetId ?? null, JSON.stringify(entry.details ?? {})],
  );
}
