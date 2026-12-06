import {
  BATCH_LABEL,
  DECISIONS,
  TITLE_TOKEN,
  batchReadiness,
  destinationFor,
  editItem,
  fileNameOf,
  isNewId,
  mergeImport,
  opMove,
  opSchedule,
  opShift,
  opSkip,
  opTemplate,
  opTreatment,
  parseTrackList,
  removeItem,
  treatmentOf,
  validateTemplate,
  visibilityOf,
  clipSecondsOf,
  makeTitle,
  type ParsedRow,
  type ReleaseBatch,
  type ReleaseItem,
  type ReleaseState,
} from "../release/core.ts";
import { DataError } from "./errors.ts";
import { appendAudit, inWorkspace, type Queryable, type Runner } from "./tx.ts";

/**
 * The YouTube Release Queue on the database. A plan and an approval step: nothing here uploads.
 * Every write runs in one transaction under the restricted role, takes a per-workspace lock (so two
 * people changing the queue at once can't both win), and adds an audit row to the same transaction.
 */

const REV = "(extract(epoch from updated_at) * 1000000)::bigint::text";
const ITEM_SELECT = `id, position, track_no AS "trackNo", track_title AS "trackTitle", video_title AS "videoTitle",
  title_custom AS "titleCustom", description, visibility, treatment, destination, clip_seconds AS "clipSeconds",
  file_label AS "fileLabel", ready, skipped, scheduled_at AS "scheduledAt", batch_no AS "batchNo",
  created_at AS "createdAt", ${REV} AS rev`;
const BATCH_SELECT = `id, batch_no AS "batchNo", status, decided_by AS "decidedBy", decided_at AS "decidedAt", status AS rev`;

type Row = Record<string, unknown>;
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v === null || v === undefined ? null : new Date(String(v)).toISOString());
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const assertId = (id: string) => {
  if (!UUID.test(id)) throw new DataError(404, "not-found", "No such record.");
};

export type ReleaseSnapshot = ReleaseState & { rev: string };

async function loadState(tx: Queryable): Promise<ReleaseSnapshot> {
  const items = await tx.query<Row>(`SELECT ${ITEM_SELECT} FROM release_items ORDER BY position, created_at, id`);
  const batches = await tx.query<Row>(`SELECT ${BATCH_SELECT} FROM release_batches ORDER BY batch_no`);
  const stamp = await tx.query<{ n: string; t: string | null; bn: string; bt: string | null }>(
    `SELECT (SELECT count(*) FROM release_items)::text AS n,
            (SELECT max((extract(epoch from updated_at) * 1000000)::bigint) FROM release_items)::text AS t,
            (SELECT count(*) FROM release_batches)::text AS bn,
            (SELECT max((extract(epoch from updated_at) * 1000000)::bigint) FROM release_batches)::text AS bt`,
  );
  const s = stamp.rows[0];
  return {
    items: items.rows.map((r) => ({ ...r, createdAt: iso(r.createdAt), scheduledAt: iso(r.scheduledAt) }) as unknown as ReleaseItem),
    batches: batches.rows.map((r) => ({ ...r, decidedAt: iso(r.decidedAt) }) as unknown as ReleaseBatch),
    rev: `${s.n}:${s.t ?? 0}:${s.bn}:${s.bt ?? 0}`,
  };
}

const lock = (tx: Queryable, ws: string) => tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`release:${ws}`]);

const WRITABLE = ["position", "videoTitle", "titleCustom", "description", "visibility", "treatment", "destination", "clipSeconds", "fileLabel", "ready", "skipped", "scheduledAt", "batchNo"] as const;
const sig = (i: ReleaseItem) => JSON.stringify(WRITABLE.map((k) => (i as unknown as Row)[k] ?? null));

/** Writes the difference between two states. Decided batches and their videos are never touched here. */
async function persist(tx: Queryable, ws: string, before: ReleaseState, after: ReleaseState): Promise<void> {
  const afterIds = new Set(after.items.map((i) => i.id));
  for (const gone of before.items.filter((i) => !afterIds.has(i.id))) {
    await tx.query("DELETE FROM release_items WHERE id = $1", [gone.id]);
  }
  const keptBatchIds = new Set(after.batches.map((b) => b.id));
  for (const gone of before.batches.filter((b) => b.status === "waiting" && !keptBatchIds.has(b.id))) {
    await tx.query("DELETE FROM release_batches WHERE id = $1 AND status = 'waiting'", [gone.id]);
  }
  for (const b of after.batches.filter((x) => isNewId(x.id))) {
    await tx.query("INSERT INTO release_batches (workspace_id, batch_no) VALUES ($1, $2)", [ws, b.batchNo]);
  }
  const old = new Map(before.items.map((i) => [i.id, i]));
  for (const item of after.items) {
    if (isNewId(item.id)) {
      await tx.query(
        `INSERT INTO release_items (workspace_id, track_no, track_title, video_title, title_custom, description, visibility,
           treatment, destination, clip_seconds, file_label, ready, position, device_ref)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [ws, item.trackNo, item.trackTitle, item.videoTitle, item.titleCustom, item.description, item.visibility,
         item.treatment, item.destination, item.clipSeconds, item.fileLabel, item.ready, item.position, item.deviceRef ?? null],
      );
      continue;
    }
    const prev = old.get(item.id);
    if (!prev || sig(prev) === sig(item)) continue;
    await tx.query(
      `UPDATE release_items SET position=$2, video_title=$3, title_custom=$4, description=$5, visibility=$6, treatment=$7,
         destination=$8, clip_seconds=$9, file_label=$10, ready=$11, skipped=$12, scheduled_at=$13, batch_no=$14
       WHERE id = $1`,
      [item.id, item.position, item.videoTitle, item.titleCustom, item.description, item.visibility, item.treatment,
       item.destination, item.clipSeconds, item.fileLabel, item.ready, item.skipped, item.scheduledAt, item.batchNo],
    );
  }
}

/** Turns a database trigger refusal into a plain 409 instead of a 500. */
async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof DataError) throw error;
    const message = (error as Error).message ?? "";
    if (/locked|final|not ready|decided batch/.test(message)) {
      throw new DataError(409, "locked", "That video or batch was already decided, so it can't be changed.");
    }
    if (/release_items_track_key|duplicate key/.test(message)) {
      throw new DataError(409, "duplicate-track", "A video with that track number is already in the queue.");
    }
    throw error;
  }
}

export async function getRelease(db: Runner, ws: string): Promise<ReleaseSnapshot> {
  return inWorkspace(db, ws, loadState);
}

function needRev(expectedRev: unknown): string {
  if (typeof expectedRev !== "string" || !expectedRev) {
    throw new DataError(400, "rev-required", "Send the rev you last saw so a race can be detected.");
  }
  return expectedRev;
}
function checkRev(current: string, expected: string) {
  if (current !== expected) throw new DataError(409, "version-conflict", "The queue changed somewhere else. Reload and try again.");
}

export const OPS = ["schedule", "shift", "move", "skip", "treatment", "template"] as const;
export type Op = (typeof OPS)[number];

export type OpResult = ReleaseSnapshot & { changed?: number; locked?: number };

/** Schedule, shift, move, skip, treatment (one or many) and title template. All are list-level: they carry the list rev. */
export async function runOp(db: Runner, ws: string, actor: string, input: unknown): Promise<OpResult> {
  const body = (input ?? {}) as Record<string, unknown>;
  const op = body.op as Op;
  if (!(OPS as readonly string[]).includes(op)) throw new DataError(400, "op-invalid", "Unknown change.");
  const expected = needRev(body.expectedRev);
  return guarded(() =>
    inWorkspace(db, ws, async (tx) => {
      await lock(tx, ws);
      const before = await loadState(tx);
      checkRev(before.rev, expected);
      let after: ReleaseState;
      let extra: { changed?: number; locked?: number } = {};
      let details: Record<string, unknown> = {};
      switch (op) {
        case "schedule":
          after = opSchedule(before, body);
          details = { videos: after.items.filter((i) => i.scheduledAt).length, batches: after.batches.length, everyDays: Number(body.everyDays ?? 2), ...(body.visibility ? { visibility: body.visibility } : {}) };
          break;
        case "shift":
          after = opShift(before, body);
          details = { days: Number(body.days) };
          break;
        case "move":
          after = opMove(before, body);
          details = { direction: body.direction };
          break;
        case "skip":
          after = opSkip(before, body);
          details = { skipped: body.skipped };
          break;
        case "treatment": {
          const r = opTreatment(before, body);
          after = r.state;
          extra = { changed: r.changed, locked: r.locked };
          details = { treatment: body.treatment, ...extra, scope: body.ids === "all" ? "all" : "chosen" };
          break;
        }
        default:
          after = opTemplate(before, body);
          details = { replaceEdited: body.replaceEdited === true };
      }
      await persist(tx, ws, before, after);
      await appendAudit(tx, ws, { actor, action: `release.${op}`, targetType: "release_queue", details });
      return { ...(await loadState(tx)), ...extra };
    }),
  );
}

export type ImportSummary = ReleaseSnapshot & { created: number; updated: number; locked: number };

async function runImport(
  db: Runner,
  ws: string,
  actor: string,
  rows: ParsedRow[],
  template: string,
  action: string,
  extraDetails: Record<string, unknown> = {},
): Promise<ImportSummary> {
  return guarded(() =>
    inWorkspace(db, ws, async (tx) => {
      await lock(tx, ws);
      const before = await loadState(tx);
      let todo = rows;
      if (rows.some((r) => r.deviceRef)) {
        const { rows: have } = await tx.query<{ device_ref: string }>("SELECT device_ref FROM release_items WHERE device_ref IS NOT NULL");
        const seen = new Set(have.map((r) => r.device_ref));
        todo = rows.filter((r) => !r.deviceRef || !seen.has(r.deviceRef));
      }
      const result = mergeImport(before, todo, template);
      await persist(tx, ws, before, result.state);
      const skipped = rows.length - todo.length;
      await appendAudit(tx, ws, {
        actor,
        action,
        targetType: "release_queue",
        details: { rows: rows.length, created: result.created, updated: result.updated, locked: result.locked, alreadyThere: skipped, ...extraDetails },
      });
      return { ...(await loadState(tx)), created: result.created, updated: result.updated + skipped, locked: result.locked };
    }),
  );
}

/** Pasted JSON or CSV, or the text of the private manifest. Every row is checked first: one bad row imports nothing. */
export async function importRelease(db: Runner, ws: string, actor: string, text: unknown, template: unknown, source: "paste" | "manifest") {
  const rows = parseTrackList(text);
  return runImport(db, ws, actor, rows, validateTemplate(template), "release.import", { source });
}

/** Videos saved on a device. Dates and decisions are never imported: the schedule is rebuilt and approvals are made here. */
export async function copyDeviceRelease(db: Runner, ws: string, actor: string, items: unknown) {
  if (!Array.isArray(items) || items.length > 200) throw new DataError(400, "bad-items", "Send up to 200 videos.");
  const rows = items.map((raw, n) => {
    const r = (raw ?? {}) as Record<string, unknown>;
    if (typeof r.id !== "string" || !r.id) throw new DataError(400, "id-required", "Each device video needs its id.");
    const title = typeof r.trackTitle === "string" ? r.trackTitle.trim() : "";
    if (!title || title.length > 200) throw new DataError(400, "title-required", `Video ${n + 1} has no valid track title.`);
    const treatment = treatmentOf(r.treatment ?? "visualizer");
    const track = r.trackNo === null || r.trackNo === undefined ? null : Number(r.trackNo);
    if (track !== null && (!Number.isInteger(track) || track < 1 || track > 9999)) throw new DataError(400, "track-invalid", `Video ${n + 1} has a bad track number.`);
    const desc = typeof r.description === "string" ? r.description.trim() : "";
    if (desc.length > 5000) throw new DataError(400, "description-too-long", "A description is too long.");
    const row: ParsedRow = {
      trackNo: track,
      title,
      description: desc,
      visibility: visibilityOf(r.visibility ?? "private"),
      fileLabel: fileNameOf(r.fileLabel),
      ready: r.ready === true,
      treatment,
      clipSeconds: treatment === "snippet" ? clipSecondsOf(r.clipSeconds) : null,
      deviceRef: r.id,
    };
    if (r.titleCustom === true && typeof r.videoTitle === "string") {
      makeTitle(TITLE_TOKEN, r.videoTitle);
      row.videoTitle = r.videoTitle;
    }
    return row;
  });
  const seen = new Set<number>();
  for (const r of rows) {
    if (r.trackNo === null) continue;
    if (seen.has(r.trackNo)) throw new DataError(400, "duplicate-track", `Track number ${r.trackNo} appears twice.`);
    seen.add(r.trackNo);
  }
  return runImport(db, ws, actor, rows, validateTemplate(undefined), "release.device_copy");
}

export async function updateItem(db: Runner, ws: string, actor: string, id: string, changes: unknown, expectedRev: unknown): Promise<ReleaseSnapshot & { item: ReleaseItem }> {
  assertId(id);
  const expected = needRev(expectedRev);
  return guarded(() =>
    inWorkspace(db, ws, async (tx) => {
      await lock(tx, ws);
      const before = await loadState(tx);
      const item = before.items.find((i) => i.id === id);
      if (!item) throw new DataError(404, "not-found", "No such video.");
      if (item.rev !== expected) throw new DataError(409, "version-conflict", "This video changed somewhere else. Reload and try again.");
      const after = editItem(before, id, changes);
      await persist(tx, ws, before, after);
      await appendAudit(tx, ws, {
        actor,
        action: "release.item_update",
        targetType: "release_item",
        targetId: id,
        details: { fields: Object.keys((changes ?? {}) as object).filter((k) => ["videoTitle", "description", "visibility", "treatment", "clipSeconds", "scheduledDate"].includes(k)) },
      });
      const fresh = await loadState(tx);
      return { ...fresh, item: fresh.items.find((i) => i.id === id)! };
    }),
  );
}

export async function deleteItem(db: Runner, ws: string, actor: string, id: string): Promise<ReleaseSnapshot> {
  assertId(id);
  return guarded(() =>
    inWorkspace(db, ws, async (tx) => {
      await lock(tx, ws);
      const before = await loadState(tx);
      const after = removeItem(before, id);
      await persist(tx, ws, before, after);
      await appendAudit(tx, ws, { actor, action: "release.item_delete", targetType: "release_item", targetId: id });
      return loadState(tx);
    }),
  );
}

/**
 * The owner's decision on one batch. Only a waiting batch of ready, dated videos can be approved, once.
 * Approving records the decision. It does not upload anything: there is no uploader.
 */
export async function decideBatch(
  db: Runner,
  ws: string,
  actor: string,
  batchId: string,
  decision: unknown,
  expectedRev: unknown,
): Promise<ReleaseSnapshot & { batch: ReleaseBatch }> {
  assertId(batchId);
  if (typeof decision !== "string" || !(DECISIONS as readonly string[]).includes(decision)) {
    throw new DataError(400, "decision-invalid", "Choose approved or rejected.");
  }
  const expected = needRev(expectedRev);
  return guarded(() =>
    inWorkspace(db, ws, async (tx) => {
      await lock(tx, ws);
      const state = await loadState(tx);
      const batch = state.batches.find((b) => b.id === batchId);
      if (!batch) throw new DataError(404, "not-found", "No such batch.");
      if (batch.status !== "waiting" || batch.rev !== expected) {
        throw new DataError(409, "version-conflict", "This batch was already decided, or changed somewhere else. A decision is final. Reload to see it.");
      }
      if (decision === "approved") {
        const ready = batchReadiness(state, batch.batchNo);
        if (!ready.ok) throw new DataError(409, "batch-not-ready", `This batch can't be approved yet. ${ready.problems.join(" ")}`);
      }
      const { rows } = await tx.query<Row>(
        `UPDATE release_batches SET status = $2, decided_by = $3, decided_at = now()
         WHERE id = $1 AND status = 'waiting' RETURNING ${BATCH_SELECT}`,
        [batchId, decision, actor],
      );
      if (!rows.length) throw new DataError(409, "version-conflict", "This batch was already decided. A decision is final.");
      await appendAudit(tx, ws, {
        actor,
        action: "release.batch_decide",
        targetType: "release_batch",
        targetId: batchId,
        details: { batchNo: batch.batchNo, decision, videos: state.items.filter((i) => i.batchNo === batch.batchNo && !i.skipped).length },
      });
      const fresh = await loadState(tx);
      return { ...fresh, batch: fresh.batches.find((b) => b.id === batchId)! };
    }),
  );
}

export { BATCH_LABEL, destinationFor };
