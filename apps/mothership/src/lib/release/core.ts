import { DataError } from "../data/errors.ts";

/**
 * The YouTube Release Queue, as plain functions on plain data. The database layer and the on-device
 * fallback both run these same functions, so a room behaves the same wherever it saves.
 *
 * This is a plan and an approval step. Nothing in here uploads, posts or contacts YouTube.
 */

export const TIME_ZONE = "America/New_York";
export const BATCH_SIZE = 4;
export const DEFAULT_EVERY_DAYS = 2;
export const DEFAULT_TIME = "18:00";
export const DEFAULT_TEMPLATE = "<Track Title>";
export const TITLE_TOKEN = "<Track Title>";

/** Public is deliberately not in this list. */
export const VISIBILITIES = ["private", "unlisted"] as const;
export const TREATMENTS = ["visualizer", "snippet", "full"] as const;
export const DESTINATIONS = ["youtube", "youtube_shorts"] as const;
export const BATCH_STATES = ["waiting", "approved", "rejected"] as const;
export const DECISIONS = ["approved", "rejected"] as const;

export type Visibility = (typeof VISIBILITIES)[number];
export type Treatment = (typeof TREATMENTS)[number];
export type Destination = (typeof DESTINATIONS)[number];
export type BatchState = (typeof BATCH_STATES)[number];

export type ReleaseItem = {
  id: string;
  position: number;
  trackNo: number | null;
  trackTitle: string;
  videoTitle: string;
  titleCustom: boolean;
  description: string;
  visibility: Visibility;
  treatment: Treatment;
  destination: Destination;
  clipSeconds: number | null;
  /** A file NAME only. Folder paths are cut off on the way in and never stored. */
  fileLabel: string;
  ready: boolean;
  skipped: boolean;
  scheduledAt: string | null;
  batchNo: number | null;
  createdAt: string;
  rev: string;
  /** Only set when a copy from a device is being imported. Never sent to the browser. */
  deviceRef?: string | null;
};

export type ReleaseBatch = {
  id: string;
  batchNo: number;
  status: BatchState;
  decidedBy: string | null;
  decidedAt: string | null;
  rev: string;
};

export type ReleaseState = { items: ReleaseItem[]; batches: ReleaseBatch[] };

const bad = (code: string, message: string, status = 400) => new DataError(status, code, message);

// ---------------------------------------------------------------- dates

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 2020 || y > 2100) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function addDays(date: string, days: number): string {
  const m = DATE_RE.exec(date)!;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return dt.toISOString().slice(0, 10);
}

const partsFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/** The date and clock time in New York for an instant. */
export function localParts(iso: string): { date: string; time: string } {
  const get: Record<string, string> = {};
  for (const p of partsFormat.formatToParts(new Date(iso))) get[p.type] = p.value;
  return { date: `${get.year}-${get.month}-${get.day}`, time: `${get.hour}:${get.minute}` };
}

/** New York wall-clock date and time to an exact instant, daylight saving included. */
export function zonedToUtcIso(date: string, time: string): string {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const wanted = Date.UTC(y, mo - 1, d, h, mi);
  let guess = wanted;
  // Two passes settle the offset, including on the days the clocks change.
  for (let i = 0; i < 2; i++) {
    const p = localParts(new Date(guess).toISOString());
    const [py, pmo, pd] = p.date.split("-").map(Number);
    const [ph, pmi] = p.time.split(":").map(Number);
    const shown = Date.UTC(py, pmo - 1, pd, ph, pmi);
    guess += wanted - shown;
  }
  return new Date(guess).toISOString();
}

export type ScheduleParams = { startDate: string; everyDays: number; time: string; visibility?: Visibility };

export function validateScheduleParams(input: unknown): ScheduleParams {
  const i = (input ?? {}) as Record<string, unknown>;
  if (!isValidDate(i.startDate)) throw bad("start-date-invalid", "Pick a start date.");
  const everyDays = i.everyDays === undefined ? DEFAULT_EVERY_DAYS : Number(i.everyDays);
  if (!Number.isInteger(everyDays) || everyDays < 1 || everyDays > 30) {
    throw bad("every-days-invalid", "Days between videos must be a whole number from 1 to 30.");
  }
  const time = i.time === undefined ? DEFAULT_TIME : i.time;
  if (typeof time !== "string" || !TIME_RE.test(time)) throw bad("time-invalid", "Time must look like 18:00.");
  const out: ScheduleParams = { startDate: i.startDate, everyDays, time };
  if (i.visibility !== undefined) out.visibility = visibilityOf(i.visibility);
  return out;
}

/** One instant per slot: every `everyDays` days at `time` New York time, from `startDate`. */
export function buildSchedule(startDate: string, count: number, everyDays = DEFAULT_EVERY_DAYS, time = DEFAULT_TIME): string[] {
  const out: string[] = [];
  for (let n = 0; n < count; n++) out.push(zonedToUtcIso(addDays(startDate, n * everyDays), time));
  return out;
}

// ---------------------------------------------------------------- fields

export function visibilityOf(value: unknown): Visibility {
  if (typeof value === "string" && (VISIBILITIES as readonly string[]).includes(value)) return value as Visibility;
  if (typeof value === "string" && value.toLowerCase() === "public") {
    throw bad("visibility-not-allowed", "Public is not allowed here. Choose private or unlisted.");
  }
  throw bad("visibility-invalid", "Choose private or unlisted.");
}

export function treatmentOf(value: unknown): Treatment {
  if (typeof value === "string" && (TREATMENTS as readonly string[]).includes(value)) return value as Treatment;
  throw bad("treatment-invalid", "Choose visualizer, snippet or full.");
}

export const destinationFor = (treatment: Treatment): Destination => (treatment === "snippet" ? "youtube_shorts" : "youtube");

export function clipSecondsOf(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 15 || n > 30) throw bad("clip-seconds-invalid", "A snippet is 15 to 30 seconds.");
  return n;
}

/** Takes a file name out of whatever was pasted. A folder path never gets past this. */
export function fileNameOf(value: unknown): string {
  if (typeof value !== "string") return "";
  const last = value.trim().split(/[\\/]/).pop() ?? "";
  return last.slice(0, 255);
}

export function makeTitle(template: string, trackTitle: string): string {
  const out = template.split(TITLE_TOKEN).join(trackTitle).trim();
  if (!out) throw bad("title-empty", "A video title can't be empty.");
  if (out.length > 100) throw bad("title-too-long", `YouTube titles are 100 characters at most. “${out.slice(0, 40)}…” is ${out.length}.`);
  if (/[<>]/.test(out)) throw bad("title-characters", "YouTube titles can't contain < or >.");
  return out;
}

export function validateTemplate(value: unknown): string {
  if (value === undefined || value === null || value === "") return DEFAULT_TEMPLATE;
  if (typeof value !== "string" || value.length > 80) throw bad("template-invalid", "The title template is too long.");
  if (!value.includes(TITLE_TOKEN)) throw bad("template-invalid", `The title template must include ${TITLE_TOKEN}.`);
  return value;
}

// ---------------------------------------------------------------- import

export type ParsedRow = {
  trackNo: number | null;
  title: string;
  description: string;
  visibility: Visibility;
  fileLabel: string;
  ready: boolean;
  treatment: Treatment;
  clipSeconds: number | null;
  /** A title edited by hand on a device. Normally absent: the title comes from the template. */
  videoTitle?: string;
  deviceRef?: string;
};

const norm = (key: string) => key.toLowerCase().replace(/[^a-z0-9]/g, "");
const ALIASES: Record<string, string> = {
  track: "track", trackno: "track", tracknumber: "track", number: "track", no: "track",
  title: "title", trackname: "title", name: "title", tracktitle: "title", songtitle: "title",
  description: "description", desc: "description",
  visibility: "visibility", privacy: "visibility",
  filepath: "file", file: "file", filename: "file", path: "file", videofile: "file",
  ready: "ready",
  treatment: "treatment", format: "treatment",
  clipseconds: "clip", clip: "clip", seconds: "clip",
};

function toBool(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  if (typeof value === "string") return ["true", "yes", "y", "1", "ready", "x"].includes(value.trim().toLowerCase());
  return false;
}

/** Comma-separated text with quotes. Tabs work too. */
export function parseCsv(text: string): string[][] {
  const delimiter = text.split("\n", 1)[0].includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v.trim() !== "")) rows.push(row);
  return rows;
}

function rowFrom(raw: Record<string, unknown>, n: number): ParsedRow {
  const f: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    const a = ALIASES[norm(k)];
    if (a && f[a] === undefined) f[a] = v;
  }
  const where = `Row ${n}`;
  const title = typeof f.title === "string" ? f.title.trim() : typeof f.title === "number" ? String(f.title) : "";
  if (!title) throw bad("title-required", `${where} has no title.`);
  if (title.length > 200) throw bad("title-too-long", `${where}: the track title is too long.`);
  let trackNo: number | null = null;
  if (f.track !== undefined && f.track !== null && String(f.track).trim() !== "") {
    trackNo = Number(String(f.track).replace(/^#/, ""));
    if (!Number.isInteger(trackNo) || trackNo < 1 || trackNo > 9999) throw bad("track-invalid", `${where}: the track number must be a whole number.`);
  }
  const description = typeof f.description === "string" ? f.description.trim() : "";
  if (description.length > 5000) throw bad("description-too-long", `${where}: the description is too long.`);
  const vis = typeof f.visibility === "string" && f.visibility.trim() !== "" ? f.visibility.trim().toLowerCase() : "private";
  let visibility: Visibility;
  try {
    visibility = visibilityOf(vis);
  } catch (e) {
    throw bad((e as DataError).code, `${where}: ${(e as DataError).message}`);
  }
  const treatment = f.treatment === undefined || String(f.treatment).trim() === "" ? "visualizer" : treatmentOf(String(f.treatment).trim().toLowerCase());
  let clipSeconds: number | null = null;
  try {
    clipSeconds = treatment === "snippet" ? clipSecondsOf(f.clip) : null;
  } catch (e) {
    throw bad((e as DataError).code, `${where}: ${(e as DataError).message}`);
  }
  return { trackNo, title, description, visibility, fileLabel: fileNameOf(f.file), ready: toBool(f.ready), treatment, clipSeconds };
}

export const MAX_IMPORT_ROWS = 200;

/** JSON (a list, or an object holding one) or CSV. Every row is checked first: one bad row imports nothing. */
export function parseTrackList(text: unknown): ParsedRow[] {
  if (typeof text !== "string" || !text.trim()) throw bad("nothing-to-import", "Paste a track list first.");
  if (text.length > 2_000_000) throw bad("too-large", "That list is too large.", 413);
  const body = text.trim();
  let records: Record<string, unknown>[];
  if (body.startsWith("[") || body.startsWith("{")) {
    let data: unknown;
    try {
      data = JSON.parse(body);
    } catch {
      throw bad("bad-json", "That isn't valid JSON.");
    }
    if (!Array.isArray(data) && data && typeof data === "object") {
      const o = data as Record<string, unknown>;
      data = o.tracks ?? o.uploads ?? o.items ?? o.videos;
    }
    if (!Array.isArray(data)) throw bad("bad-json", "Expected a list of tracks.");
    if (data.some((r) => !r || typeof r !== "object" || Array.isArray(r))) throw bad("bad-json", "Each track must be an object.");
    records = data as Record<string, unknown>[];
  } else {
    const rows = parseCsv(body);
    if (rows.length < 2) throw bad("bad-csv", "A CSV needs a header row and at least one track.");
    const header = rows[0];
    records = rows.slice(1).map((cells) => Object.fromEntries(header.map((h, idx) => [h, cells[idx] ?? ""])));
  }
  if (!records.length) throw bad("nothing-to-import", "That list has no tracks.");
  if (records.length > MAX_IMPORT_ROWS) throw bad("too-many", `Import ${MAX_IMPORT_ROWS} tracks or fewer at a time.`);
  const parsed = records.map((r, i) => rowFrom(r, i + 1));
  const seen = new Set<number>();
  for (const r of parsed) {
    if (r.trackNo === null) continue;
    if (seen.has(r.trackNo)) throw bad("duplicate-track", `Track number ${r.trackNo} appears twice.`);
    seen.add(r.trackNo);
  }
  return parsed;
}

// ---------------------------------------------------------------- state

export const isFrozen = (item: ReleaseItem, batches: ReleaseBatch[]) =>
  item.batchNo !== null && batches.some((b) => b.batchNo === item.batchNo && b.status !== "waiting");

const byPosition = (a: ReleaseItem, b: ReleaseItem) => a.position - b.position;
const NEW = "new:";
export const isNewId = (id: string) => id.startsWith(NEW);

function clone(state: ReleaseState): ReleaseState {
  return { items: state.items.map((i) => ({ ...i })), batches: state.batches.map((b) => ({ ...b })) };
}

function dropEmptyWaitingBatches(state: ReleaseState) {
  state.batches = state.batches.filter((b) => b.status !== "waiting" || state.items.some((i) => i.batchNo === b.batchNo));
}

export type ImportResult = { state: ReleaseState; created: number; updated: number; locked: number };

/**
 * Adds new tracks at the end. A track number that is already in the queue only refreshes `ready` and
 * the file name (so "ready" can flip when a video finishes rendering). Titles, dates and choices you
 * made are never overwritten, and videos in a decided batch are left alone.
 */
export function mergeImport(state: ReleaseState, rows: ParsedRow[], template: string): ImportResult {
  const next = clone(state);
  let created = 0;
  let updated = 0;
  let locked = 0;
  let position = next.items.reduce((m, i) => Math.max(m, i.position), 0);
  const ordered = rows.map((r, i) => ({ r, i })).sort((a, b) => (a.r.trackNo ?? Infinity) - (b.r.trackNo ?? Infinity) || a.i - b.i);
  for (const { r } of ordered) {
    const existing = r.trackNo === null ? undefined : next.items.find((i) => i.trackNo === r.trackNo);
    if (existing) {
      if (isFrozen(existing, next.batches)) locked++;
      else if (existing.ready !== r.ready || existing.fileLabel !== r.fileLabel) {
        existing.ready = r.ready;
        existing.fileLabel = r.fileLabel;
        updated++;
      }
      continue;
    }
    position += 1;
    next.items.push({
      id: `${NEW}${created}`,
      position,
      trackNo: r.trackNo,
      trackTitle: r.title,
      videoTitle: r.videoTitle ? makeTitle(TITLE_TOKEN, r.videoTitle) : makeTitle(template, r.title),
      titleCustom: Boolean(r.videoTitle),
      description: r.description,
      visibility: r.visibility,
      treatment: r.treatment,
      destination: destinationFor(r.treatment),
      clipSeconds: r.clipSeconds,
      fileLabel: r.fileLabel,
      ready: r.ready,
      skipped: false,
      scheduledAt: null,
      batchNo: null,
      createdAt: new Date().toISOString(),
      rev: "",
      deviceRef: r.deviceRef ?? null,
    });
    created++;
  }
  return { state: next, created, updated, locked };
}

/** Builds dates and batches of four for every video that isn't skipped or already decided. */
export function opSchedule(state: ReleaseState, raw: unknown): ReleaseState {
  const params = validateScheduleParams(raw);
  const next = clone(state);
  const targets = next.items.filter((i) => !i.skipped && !isFrozen(i, next.batches)).sort(byPosition);
  if (!targets.length) throw bad("nothing-to-schedule", "There are no videos to schedule.");
  const slots = buildSchedule(params.startDate, targets.length, params.everyDays, params.time);
  const firstBatch = next.batches.filter((b) => b.status !== "waiting").reduce((m, b) => Math.max(m, b.batchNo), 0) + 1;
  targets.forEach((item, n) => {
    item.scheduledAt = slots[n];
    item.batchNo = firstBatch + Math.floor(n / BATCH_SIZE);
    if (params.visibility) item.visibility = params.visibility;
  });
  next.batches = next.batches.filter((b) => b.status !== "waiting");
  const last = firstBatch + Math.floor((targets.length - 1) / BATCH_SIZE);
  for (let n = firstBatch; n <= last; n++) next.batches.push({ id: `${NEW}b${n}`, batchNo: n, status: "waiting", decidedBy: null, decidedAt: null, rev: "waiting" });
  next.batches.sort((a, b) => a.batchNo - b.batchNo);
  return next;
}

/** Moves every undecided date by whole days, keeping the New York clock time. */
export function opShift(state: ReleaseState, raw: unknown): ReleaseState {
  const days = Number((raw as { days?: unknown })?.days);
  if (!Number.isInteger(days) || days === 0 || Math.abs(days) > 365) throw bad("days-invalid", "Shift by a whole number of days, other than 0.");
  const next = clone(state);
  const targets = next.items.filter((i) => i.scheduledAt && !isFrozen(i, next.batches));
  if (!targets.length) throw bad("nothing-to-shift", "There are no scheduled videos to shift.");
  for (const item of targets) {
    const p = localParts(item.scheduledAt!);
    item.scheduledAt = zonedToUtcIso(addDays(p.date, days), p.time);
  }
  return next;
}

/** Swaps a video with its neighbour: the songs trade places, the dates and batches stay put. */
export function opMove(state: ReleaseState, raw: unknown): ReleaseState {
  const { id, direction } = (raw ?? {}) as { id?: unknown; direction?: unknown };
  if (direction !== "up" && direction !== "down") throw bad("direction-invalid", "Move up or down.");
  const next = clone(state);
  const movable = next.items.filter((i) => !i.skipped && !isFrozen(i, next.batches)).sort(byPosition);
  const at = movable.findIndex((i) => i.id === id);
  if (at < 0) {
    if (next.items.some((i) => i.id === id)) throw bad("locked", "That video is skipped or in a decided batch, so it can't be moved.", 409);
    throw bad("not-found", "No such video.", 404);
  }
  const other = movable[direction === "up" ? at - 1 : at + 1];
  if (!other) throw bad("cannot-move", direction === "up" ? "It is already first." : "It is already last.");
  const a = movable[at];
  [a.position, other.position] = [other.position, a.position];
  [a.scheduledAt, other.scheduledAt] = [other.scheduledAt, a.scheduledAt];
  [a.batchNo, other.batchNo] = [other.batchNo, a.batchNo];
  return next;
}

/** Skips a video (it leaves the schedule), or puts it back (unscheduled until the schedule is rebuilt). */
export function opSkip(state: ReleaseState, raw: unknown): ReleaseState {
  const { id, skipped } = (raw ?? {}) as { id?: unknown; skipped?: unknown };
  if (typeof skipped !== "boolean") throw bad("skipped-invalid", "Say whether to skip or restore.");
  const next = clone(state);
  const item = next.items.find((i) => i.id === id);
  if (!item) throw bad("not-found", "No such video.", 404);
  if (isFrozen(item, next.batches)) throw bad("locked", "That video is in a decided batch and is locked.", 409);
  item.skipped = skipped;
  if (skipped) {
    item.scheduledAt = null;
    item.batchNo = null;
  }
  dropEmptyWaitingBatches(next);
  return next;
}

export type TreatmentResult = { state: ReleaseState; changed: number; locked: number };

/** Sets the treatment on chosen videos (or all). Videos in a decided batch are left alone and counted. */
export function opTreatment(state: ReleaseState, raw: unknown): TreatmentResult {
  const { ids, treatment, clipSeconds } = (raw ?? {}) as { ids?: unknown; treatment?: unknown; clipSeconds?: unknown };
  const t = treatmentOf(treatment);
  const clip = t === "snippet" ? clipSecondsOf(clipSeconds) : null;
  if (ids !== "all" && (!Array.isArray(ids) || !ids.length || ids.some((x) => typeof x !== "string"))) {
    throw bad("ids-invalid", "Choose some videos, or all.");
  }
  const next = clone(state);
  let changed = 0;
  let locked = 0;
  const chosen = ids === "all" ? next.items : next.items.filter((i) => (ids as string[]).includes(i.id));
  if (ids !== "all" && chosen.length !== new Set(ids as string[]).size) throw bad("not-found", "One of those videos no longer exists.", 404);
  for (const item of chosen) {
    if (isFrozen(item, next.batches)) {
      locked++;
      continue;
    }
    const keepClip = t === "snippet" && clip === null ? item.clipSeconds : clip;
    if (item.treatment !== t || item.clipSeconds !== keepClip) changed++;
    item.treatment = t;
    item.destination = destinationFor(t);
    item.clipSeconds = t === "snippet" ? keepClip : null;
  }
  return { state: next, changed, locked };
}

/** Rewrites generated video titles from a template. Titles you edited by hand are kept unless asked. */
export function opTemplate(state: ReleaseState, raw: unknown): ReleaseState {
  const input = (raw ?? {}) as { template?: unknown; replaceEdited?: unknown };
  const template = validateTemplate(input.template);
  const next = clone(state);
  for (const item of next.items) {
    if (isFrozen(item, next.batches)) continue;
    if (item.titleCustom && input.replaceEdited !== true) continue;
    item.videoTitle = makeTitle(template, item.trackTitle);
    item.titleCustom = false;
  }
  return next;
}

/** Edits one video. Visibility can only be private or unlisted. */
export function editItem(state: ReleaseState, id: string, raw: unknown): ReleaseState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw bad("bad-body", "Send a JSON object.");
  const c = raw as Record<string, unknown>;
  const next = clone(state);
  const item = next.items.find((i) => i.id === id);
  if (!item) throw bad("not-found", "No such video.", 404);
  if (isFrozen(item, next.batches)) throw bad("locked", "That video is in a decided batch and is locked.", 409);
  let touched = 0;
  if (c.videoTitle !== undefined) {
    if (typeof c.videoTitle !== "string") throw bad("title-empty", "A video title can't be empty.");
    item.videoTitle = makeTitle(TITLE_TOKEN, c.videoTitle);
    item.titleCustom = true;
    touched++;
  }
  if (c.description !== undefined) {
    if (typeof c.description !== "string" || c.description.length > 5000) throw bad("description-too-long", "The description is too long.");
    item.description = c.description.trim();
    touched++;
  }
  if (c.visibility !== undefined) {
    item.visibility = visibilityOf(c.visibility);
    touched++;
  }
  if (c.treatment !== undefined || c.clipSeconds !== undefined) {
    const t = c.treatment === undefined ? item.treatment : treatmentOf(c.treatment);
    const clip = t === "snippet" ? (c.clipSeconds === undefined ? item.clipSeconds : clipSecondsOf(c.clipSeconds)) : null;
    item.treatment = t;
    item.destination = destinationFor(t);
    item.clipSeconds = clip;
    touched++;
  }
  if (c.scheduledDate !== undefined) {
    if (!isValidDate(c.scheduledDate)) throw bad("date-invalid", "Pick a valid date.");
    if (!item.scheduledAt) throw bad("not-scheduled", "Build the schedule first, then change a date.");
    item.scheduledAt = zonedToUtcIso(c.scheduledDate, localParts(item.scheduledAt).time);
    touched++;
  }
  if (!touched) throw bad("nothing-to-change", "No allowed fields to change.");
  return next;
}

/** Removes a video from the queue (not a decided one). */
export function removeItem(state: ReleaseState, id: string): ReleaseState {
  const next = clone(state);
  const item = next.items.find((i) => i.id === id);
  if (!item) throw bad("not-found", "No such video.", 404);
  if (isFrozen(item, next.batches)) throw bad("locked", "That video is in a decided batch and is locked.", 409);
  next.items = next.items.filter((i) => i.id !== id);
  dropEmptyWaitingBatches(next);
  return next;
}

/** A batch can be approved only when it holds videos, none is skipped, and every one is dated and ready. */
export function batchReadiness(state: ReleaseState, batchNo: number): { ok: boolean; problems: string[] } {
  const members = state.items.filter((i) => i.batchNo === batchNo && !i.skipped);
  const problems: string[] = [];
  if (!members.length) problems.push("It has no videos.");
  const notReady = members.filter((i) => !i.ready).length;
  if (notReady) problems.push(`${notReady} video${notReady === 1 ? " is" : "s are"} not ready.`);
  if (members.some((i) => !i.scheduledAt)) problems.push("A video has no date.");
  return { ok: problems.length === 0, problems };
}

export const BATCH_LABEL: Record<BatchState, string> = {
  waiting: "Waiting for Cody",
  approved: "Approved — waiting for YouTube connection",
  rejected: "Rejected — will not go out",
};

export function countsByTreatment(items: ReleaseItem[]): { visualizer: number; snippet: number; full: number; skipped: number } {
  const out = { visualizer: 0, snippet: 0, full: 0, skipped: 0 };
  for (const i of items) {
    if (i.skipped) out.skipped++;
    else out[i.treatment]++;
  }
  return out;
}
