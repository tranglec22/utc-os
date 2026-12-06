import { test } from "node:test";
import assert from "node:assert/strict";
import { DataError } from "../data/errors.ts";
import {
  buildSchedule,
  countsByTreatment,
  editItem,
  localParts,
  makeTitle,
  mergeImport,
  opMove,
  opSchedule,
  opShift,
  opSkip,
  opTemplate,
  opTreatment,
  parseTrackList,
  removeItem,
  zonedToUtcIso,
  type ReleaseState,
} from "./core.ts";
import { getPublisher } from "./publisher.ts";

const code = (c: string) => (e: unknown) => e instanceof DataError && e.code === c;
const sample = (n: number) =>
  JSON.stringify(
    Array.from({ length: n }, (_, i) => ({
      "track#": i + 1,
      title: `Sample Track ${String(i + 1).padStart(2, "0")} (sample)`,
      description: "Sample description",
      visibility: "private",
      "file path": `/private/sample/folder/track-${i + 1}.mp4`,
      ready: i % 2 === 0 ? "yes" : "no",
    })),
  );
const empty: ReleaseState = { items: [], batches: [] };
const seeded = (n: number) => mergeImport(empty, parseTrackList(sample(n)), "<Track Title>").state;

test("schedule: 32 tracks every 2 days at 6:00 PM New York, from December 12, 2026 to February 12, 2027", () => {
  const slots = buildSchedule("2026-12-12", 32);
  assert.equal(slots.length, 32);
  assert.equal(slots[0], "2026-12-12T23:00:00.000Z");
  assert.equal(slots[1], "2026-12-14T23:00:00.000Z");
  assert.equal(localParts(slots[31]).date, "2027-02-12");
  assert.equal(localParts(slots[31]).time, "18:00");
  assert.ok(slots.every((s) => localParts(s).time === "18:00"), "always 6:00 PM local");
});

test("schedule: 6:00 PM stays 6:00 PM across the March 2027 clock change", () => {
  const slots = buildSchedule("2027-03-12", 3);
  assert.deepEqual(slots, ["2027-03-12T23:00:00.000Z", "2027-03-14T22:00:00.000Z", "2027-03-16T22:00:00.000Z"]);
  assert.equal(zonedToUtcIso("2026-11-01", "18:00"), "2026-11-01T23:00:00.000Z", "after the November change it is EST");
  assert.equal(zonedToUtcIso("2026-10-31", "18:00"), "2026-10-31T22:00:00.000Z");
});

test("titles: default is exactly the track title, a template adds to it, and YouTube's limits hold", () => {
  assert.equal(makeTitle("<Track Title>", "Ember Road"), "Ember Road");
  assert.equal(makeTitle("<Track Title> – Lil Wiz-Nap", "Ember Road"), "Ember Road – Lil Wiz-Nap");
  assert.throws(() => makeTitle("<Track Title>", "x".repeat(101)), code("title-too-long"));
  assert.throws(() => makeTitle("<Track Title> <b>", "x"), code("title-characters"));
  assert.throws(() => opTemplate(empty, { template: "no token here" }), code("template-invalid"));
});

test("import: JSON and CSV, headers in the manifest's own words, folders cut to file names, public refused", () => {
  const rows = parseTrackList(sample(3));
  assert.equal(rows[0].trackNo, 1);
  assert.equal(rows[0].fileLabel, "track-1.mp4", "the folder part of the path is dropped on the way in");
  assert.equal(rows[0].ready, true);
  assert.equal(rows[1].ready, false);
  assert.equal(rows[0].treatment, "visualizer");

  const csv = 'track#,title,description,visibility,file path,ready\n1,"Song, One (sample)","Line one",unlisted,C:\\sample\\song1.mp4,true\n2,Song Two (sample),,,/x/song2.mp4,false';
  const c = parseTrackList(csv);
  assert.equal(c[0].title, "Song, One (sample)");
  assert.equal(c[0].visibility, "unlisted");
  assert.equal(c[0].fileLabel, "song1.mp4");
  assert.equal(c[1].visibility, "private");
  assert.equal(parseTrackList(JSON.stringify({ uploads: [{ title: "A" }] }))[0].title, "A");

  assert.throws(() => parseTrackList(JSON.stringify([{ title: "A", visibility: "public" }])), code("visibility-not-allowed"));
  assert.throws(() => parseTrackList(JSON.stringify([{ title: "A", visibility: "friends" }])), code("visibility-invalid"));
  assert.throws(() => parseTrackList(JSON.stringify([{ title: "" }])), code("title-required"));
  assert.throws(() => parseTrackList(JSON.stringify([{ title: "A", "track#": 1 }, { title: "B", "track#": 1 }])), code("duplicate-track"));
  assert.throws(() => parseTrackList(JSON.stringify([{ title: "A", treatment: "snippet", clip: 45 }])), code("clip-seconds-invalid"));
  assert.throws(() => parseTrackList("not a list"), code("bad-csv"));
  assert.throws(() => parseTrackList("   "), code("nothing-to-import"));
});

test("import: new tracks go on the end, a repeat only refreshes ready and the file name", () => {
  const first = mergeImport(empty, parseTrackList(sample(3)), "<Track Title>");
  assert.equal(first.created, 3);
  const again = mergeImport(first.state, parseTrackList(sample(3).replace(/"no"/g, '"yes"')), "<Track Title>");
  assert.equal(again.created, 0);
  assert.equal(again.updated, 1, "the one not-ready track is now ready");
  assert.equal(again.state.items.length, 3);
  const more = mergeImport(again.state, parseTrackList(sample(5)), "<Track Title>");
  assert.equal(more.created, 2);
  assert.deepEqual(more.state.items.map((i) => i.position), [1, 2, 3, 4, 5]);
});

test("schedule: batches of four, skipped videos are left out, nothing is public", () => {
  let state = seeded(10);
  state = opSkip(state, { id: state.items[2].id, skipped: true });
  state = opSchedule(state, { startDate: "2026-12-12", everyDays: 2, time: "18:00", visibility: "unlisted" });
  const active = state.items.filter((i) => !i.skipped);
  assert.equal(active.length, 9);
  assert.deepEqual(state.batches.map((b) => b.batchNo), [1, 2, 3]);
  assert.deepEqual(active.map((i) => i.batchNo), [1, 1, 1, 1, 2, 2, 2, 2, 3]);
  assert.ok(active.every((i) => i.visibility === "unlisted"));
  assert.equal(state.items[2].scheduledAt, null);
  assert.ok(state.batches.every((b) => b.status === "waiting"));
  assert.throws(() => opSchedule(state, { startDate: "12/12/2026" }), code("start-date-invalid"));
  assert.throws(() => opSchedule(state, { startDate: "2026-12-12", visibility: "public" }), code("visibility-not-allowed"));
  assert.throws(() => opSchedule(state, { startDate: "2026-12-12", everyDays: 0 }), code("every-days-invalid"));
  assert.throws(() => opSchedule(empty, { startDate: "2026-12-12" }), code("nothing-to-schedule"));
});

test("editing the schedule: shift keeps 6 PM, move swaps songs but keeps dates, skip leaves a gap that a rebuild closes", () => {
  let state = opSchedule(seeded(6), { startDate: "2027-03-10" });
  const [a, b] = state.items;
  const dateA = a.scheduledAt;
  const dateB = b.scheduledAt;
  state = opMove(state, { id: a.id, direction: "down" });
  const movedA = state.items.find((i) => i.id === a.id)!;
  const movedB = state.items.find((i) => i.id === b.id)!;
  assert.equal(movedA.scheduledAt, dateB, "the song trades places, the slot stays");
  assert.equal(movedB.scheduledAt, dateA);
  assert.equal(movedA.position, 2);
  assert.throws(() => opMove(state, { id: movedB.id, direction: "up" }), code("cannot-move"));

  const shifted = opShift(state, { days: 3 });
  assert.equal(localParts(shifted.items.find((i) => i.id === b.id)!.scheduledAt!).date, "2027-03-13");
  assert.equal(localParts(shifted.items[2].scheduledAt!).time, "18:00", "still 6 PM after the clock change");
  assert.throws(() => opShift(state, { days: 0 }), code("days-invalid"));

  const skipped = opSkip(state, { id: state.items[0].id, skipped: true });
  assert.equal(skipped.items.filter((i) => i.batchNo === 1).length, 3, "the batch just has one fewer");
  const rebuilt = opSchedule(opSkip(skipped, { id: state.items[0].id, skipped: false }), { startDate: "2027-03-10" });
  assert.equal(rebuilt.items.filter((i) => i.batchNo === 1).length, 4);
});

test("a decided batch is locked: no edit, move, skip, shift, treatment, template or removal reaches its videos", () => {
  let state = opSchedule(seeded(8), { startDate: "2026-12-12" });
  const first = state.batches[0];
  state = { ...state, batches: state.batches.map((b) => (b.id === first.id ? { ...b, status: "approved", decidedBy: "o@x", decidedAt: "2026-12-01T00:00:00Z" } : b)) };
  const locked = state.items.find((i) => i.batchNo === 1)!;
  const open = state.items.find((i) => i.batchNo === 2)!;
  assert.throws(() => editItem(state, locked.id, { description: "x" }), code("locked"));
  assert.throws(() => opSkip(state, { id: locked.id, skipped: true }), code("locked"));
  assert.throws(() => removeItem(state, locked.id), code("locked"));
  assert.throws(() => opMove(state, { id: locked.id, direction: "down" }), code("locked"));
  const t = opTreatment(state, { ids: "all", treatment: "full" });
  assert.equal(t.locked, 4);
  assert.equal(t.changed, 4);
  assert.ok(t.state.items.filter((i) => i.batchNo === 1).every((i) => i.treatment === "visualizer"));
  assert.equal(opShift(state, { days: 1 }).items.find((i) => i.id === locked.id)!.scheduledAt, locked.scheduledAt);
  assert.equal(opTemplate(state, { template: "<Track Title> X" }).items.find((i) => i.id === locked.id)!.videoTitle, locked.videoTitle);
  // The first video that can move is the first one of batch 2, so it can't move up past the locked batch.
  assert.throws(() => opMove(state, { id: open.id, direction: "up" }), code("cannot-move"));
  // A rebuild starts the open videos after the decided batch and never touches it.
  const rebuilt = opSchedule(state, { startDate: "2027-01-01" });
  assert.deepEqual(rebuilt.batches.map((b) => [b.batchNo, b.status]), [[1, "approved"], [2, "waiting"]]);
  assert.equal(rebuilt.items.find((i) => i.id === locked.id)!.scheduledAt, locked.scheduledAt);
});

test("treatment: defaults to visualizer, snippets go to YouTube Shorts only, counts are per treatment", () => {
  let state = seeded(6);
  assert.ok(state.items.every((i) => i.treatment === "visualizer" && i.destination === "youtube"));
  const two = [state.items[0].id, state.items[1].id];
  state = opTreatment(state, { ids: two, treatment: "snippet", clipSeconds: 20 }).state;
  assert.ok(state.items.slice(0, 2).every((i) => i.destination === "youtube_shorts" && i.clipSeconds === 20));
  state = opTreatment(state, { ids: [state.items[2].id], treatment: "full" }).state;
  assert.deepEqual(countsByTreatment(state.items), { visualizer: 3, snippet: 2, full: 1, skipped: 0 });
  const back = opTreatment(state, { ids: two, treatment: "full" }).state;
  assert.ok(back.items.slice(0, 2).every((i) => i.destination === "youtube" && i.clipSeconds === null));
  assert.throws(() => opTreatment(state, { ids: two, treatment: "snippet", clipSeconds: 5 }), code("clip-seconds-invalid"));
  assert.throws(() => opTreatment(state, { ids: two, treatment: "reel" }), code("treatment-invalid"));
  assert.throws(() => editItem(state, state.items[0].id, { destination: "tiktok" }), code("nothing-to-change"));
  assert.throws(() => opTreatment(state, { ids: ["nope"], treatment: "full" }), code("not-found"));
});

test("editing one video: title, description, visibility (never public), date, treatment", () => {
  const state = opSchedule(seeded(2), { startDate: "2026-12-12" });
  const id = state.items[0].id;
  const edited = editItem(state, id, { videoTitle: "A New Name", description: "d", visibility: "unlisted", scheduledDate: "2026-12-20" });
  const item = edited.items[0];
  assert.equal(item.videoTitle, "A New Name");
  assert.equal(item.titleCustom, true);
  assert.equal(item.visibility, "unlisted");
  assert.equal(localParts(item.scheduledAt!).date, "2026-12-20");
  assert.equal(localParts(item.scheduledAt!).time, "18:00");
  assert.throws(() => editItem(state, id, { visibility: "public" }), code("visibility-not-allowed"));
  assert.throws(() => editItem(state, id, { videoTitle: "Bad <title>" }), code("title-characters"));
  assert.throws(() => editItem(state, id, { scheduledDate: "nope" }), code("date-invalid"));
  assert.throws(() => editItem(state, id, { batchNo: 9, ready: true }), code("nothing-to-change"));
  assert.throws(() => editItem(seeded(1), seeded(1).items[0].id, { scheduledDate: "2026-12-20" }), code("not-scheduled"));
  // A hand-edited title survives a template change unless asked.
  const kept = opTemplate(edited, { template: "<Track Title> – Lil Wiz-Nap" });
  assert.equal(kept.items[0].videoTitle, "A New Name");
  assert.equal(kept.items[1].videoTitle, "Sample Track 02 (sample) – Lil Wiz-Nap");
  assert.equal(opTemplate(edited, { template: "<Track Title> – Lil Wiz-Nap", replaceEdited: true }).items[0].videoTitle, "Sample Track 01 (sample) – Lil Wiz-Nap");
});

test("the only publisher says not connected and cannot upload", async () => {
  const p = getPublisher();
  assert.equal(p.status().connected, false);
  const result = await p.upload({} as never);
  assert.equal(result.ok, false);
});
