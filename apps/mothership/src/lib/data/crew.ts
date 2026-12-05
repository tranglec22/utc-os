import { AGENTS } from "../agents.ts";
import { CREW_STATES_SETTABLE } from "./entities.ts";
import { DataError } from "./errors.ts";
import { appendAudit, inWorkspace, type Queryable, type Runner } from "./tx.ts";

/**
 * Bot City on the database. Who the crew are (names, roles, portraits) comes from the roster in code.
 * The database holds what the owner decides about each agent: a state and a note.
 *
 * Honesty rule: "available" and "busy" would claim a live agent. No agent runtime is built and no AI is
 * connected, so the app can only ever set offline, paused or retired. New agents start offline.
 */

export type CrewRecord = {
  slug: string;
  name: string;
  kind: "core" | "specialist";
  roleTitle: string;
  portraitStatus: string;
  status: string;
  summary: string;
  createdAt: string;
  rev: string;
};

const REV = "(extract(epoch from a.updated_at) * 1000000)::bigint::text";
const SELECT = `a.slug, a.name, a.kind, p.role_title AS "roleTitle", p.portrait_status AS "portraitStatus",
  a.status, coalesce(p.summary, '') AS summary, a.created_at AS "createdAt", ${REV} AS rev`;
const FROM = "agents a JOIN agent_profiles p ON p.agent_id = a.id";

type Row = Record<string, unknown>;
function toRecord(row: Row): CrewRecord {
  const out = { ...row } as Record<string, unknown>;
  if (out.createdAt instanceof Date) out.createdAt = out.createdAt.toISOString();
  return out as unknown as CrewRecord;
}

export const ROSTER_SLUGS: readonly string[] = AGENTS.map((a) => a.id);

export type CrewChanges = { status?: unknown; summary?: unknown };

export function validateCrewChanges(input: unknown): { status?: string; summary?: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new DataError(400, "bad-body", "Send a JSON object.");
  const i = input as CrewChanges;
  const out: { status?: string; summary?: string } = {};
  if (i.status !== undefined) {
    if (typeof i.status !== "string" || !(CREW_STATES_SETTABLE as readonly string[]).includes(i.status)) {
      throw new DataError(
        400,
        "status-not-allowed",
        "An agent can only be marked offline, paused or retired here. Available and busy need a real agent runtime, which is not built.",
      );
    }
    out.status = i.status;
  }
  if (i.summary !== undefined) {
    if (typeof i.summary !== "string") throw new DataError(400, "summary-invalid", "The note must be text.");
    const summary = i.summary.trim();
    if (summary.length > 2000) throw new DataError(400, "summary-too-long", "That note is too long.");
    out.summary = summary;
  }
  if (!Object.keys(out).length) throw new DataError(400, "nothing-to-change", "No allowed fields to change.");
  return out;
}

export async function listCrew(db: Runner, ws: string): Promise<CrewRecord[]> {
  return inWorkspace(db, ws, async (tx) => {
    const { rows } = await tx.query<Row>(`SELECT ${SELECT} FROM ${FROM} ORDER BY a.created_at, a.slug`);
    return rows.map(toRecord);
  });
}

async function seedOne(tx: Queryable, ws: string, slug: string, overrides: { status?: string; summary?: string }): Promise<boolean> {
  const agent = AGENTS.find((a) => a.id === slug);
  if (!agent) throw new DataError(400, "unknown-agent", "That agent is not on the roster.");
  const found = await tx.query("SELECT 1 FROM agents WHERE slug = $1", [slug]);
  if (found.rows.length) return false;
  const { rows } = await tx.query<{ id: string }>(
    `INSERT INTO agents (workspace_id, slug, name, kind, status) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [ws, slug, agent.name, agent.kind, overrides.status ?? "offline"],
  );
  await tx.query(
    `INSERT INTO agent_profiles (workspace_id, agent_id, role_title, department_label, summary, portrait_status)
     VALUES ($1, $2, $3, NULL, $4, $5)`,
    [ws, rows[0].id, agent.role, overrides.summary ?? null, agent.portraitStatus],
  );
  return true;
}

/** Add roster agents that are not in the database yet. Safe to repeat. Everyone starts offline. */
export async function seedCrew(db: Runner, ws: string, actor: string, slugs?: unknown): Promise<{ added: number; existing: number }> {
  let wanted: string[] = [...ROSTER_SLUGS];
  if (slugs !== undefined) {
    if (!Array.isArray(slugs) || slugs.some((s) => typeof s !== "string" || !ROSTER_SLUGS.includes(s))) {
      throw new DataError(400, "unknown-agent", "Only agents on the roster can be added.");
    }
    wanted = slugs as string[];
  }
  return inWorkspace(db, ws, async (tx) => {
    let added = 0;
    for (const slug of wanted) if (await seedOne(tx, ws, slug, {})) added += 1;
    await appendAudit(tx, ws, { actor, action: "agent.seed", targetType: "agent", details: { added, existing: wanted.length - added } });
    return { added, existing: wanted.length - added };
  });
}

export async function updateCrew(
  db: Runner,
  ws: string,
  actor: string,
  slug: string,
  input: unknown,
  expectedRev: unknown,
): Promise<CrewRecord> {
  if (!ROSTER_SLUGS.includes(slug)) throw new DataError(404, "unknown-agent", "That agent is not on the roster.");
  if (typeof expectedRev !== "string" || !expectedRev) {
    throw new DataError(400, "rev-required", "Send the rev you last saw so a race can be detected.");
  }
  const changes = validateCrewChanges(input);
  return inWorkspace(db, ws, async (tx) => {
    const sets = ["updated_at = now()"];
    const params: unknown[] = [slug, expectedRev];
    if (changes.status !== undefined) {
      params.push(changes.status);
      sets.push(`status = $${params.length}`);
    }
    const { rows } = await tx.query<{ id: string }>(
      `UPDATE agents a SET ${sets.join(", ")} WHERE a.slug = $1 AND ${REV} = $2 RETURNING a.id`,
      params,
    );
    if (!rows.length) {
      const exists = await tx.query("SELECT 1 FROM agents WHERE slug = $1", [slug]);
      if (exists.rows.length) throw new DataError(409, "version-conflict", "This changed somewhere else. Reload and try again.");
      throw new DataError(404, "not-in-database", "That agent is not in the database yet. Add the crew first.");
    }
    if (changes.summary !== undefined) {
      await tx.query("UPDATE agent_profiles SET summary = $2, updated_at = now() WHERE agent_id = $1", [rows[0].id, changes.summary || null]);
    }
    await appendAudit(tx, ws, {
      actor,
      action: "agent.update",
      targetType: "agent",
      targetId: slug,
      details: { fields: Object.keys(changes), ...(changes.status ? { status: changes.status } : {}) },
    });
    const { rows: out } = await tx.query<Row>(`SELECT ${SELECT} FROM ${FROM} WHERE a.slug = $1`, [slug]);
    return toRecord(out[0]);
  });
}

/** Copy offices edited on the device: adds missing agents with the device state and note. Repeatable. */
export async function copyDeviceCrew(db: Runner, ws: string, actor: string, items: unknown): Promise<{ copied: number; skipped: number }> {
  if (!Array.isArray(items) || items.length > 50) throw new DataError(400, "bad-items", "Send up to 50 agents.");
  const prepared = items.map((item) => {
    const rec = (item ?? {}) as { slug?: unknown; status?: unknown; summary?: unknown };
    if (typeof rec.slug !== "string" || !ROSTER_SLUGS.includes(rec.slug)) throw new DataError(400, "unknown-agent", "Only agents on the roster can be copied.");
    return { slug: rec.slug, ...validateCrewChanges({ status: rec.status ?? "offline", summary: rec.summary ?? "" }) };
  });
  return inWorkspace(db, ws, async (tx) => {
    let copied = 0;
    let skipped = 0;
    for (const p of prepared) {
      if (await seedOne(tx, ws, p.slug, { status: p.status, summary: p.summary })) copied += 1;
      else skipped += 1;
    }
    await appendAudit(tx, ws, { actor, action: "agent.device_copy", targetType: "agent", details: { copied, skipped } });
    return { copied, skipped };
  });
}
