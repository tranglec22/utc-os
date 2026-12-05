import { test } from "node:test";
import assert from "node:assert/strict";
import {
  advance, clearQueue, currentTrack, cycleRepeat, emptyQueue, enqueue, enqueueNext, jumpTo, moveItem, removeAt,
  replaceQueue, restore, retreat, snapshot, toggleShuffle,
} from "./queue.ts";
import type { Track } from "./types.ts";

const t = (id: string): Track => ({ id, title: `Song ${id}`, src: `/x/${id}`, origin: "folder" });
const abc = [t("a"), t("b"), t("c")];
const ids = (s: { items: Track[] }) => s.items.map((x) => x.id).join("");

test("empty queue has no current song and cannot advance", () => {
  const q = emptyQueue();
  assert.equal(currentTrack(q), null);
  assert.equal(advance(q, false).action, "stop");
  assert.equal(retreat(q, 0).action, "stop");
});

test("replaceQueue starts at the chosen song and drops duplicate ids", () => {
  const q = replaceQueue(emptyQueue(), [t("a"), t("b"), t("a"), t("c")], 3);
  assert.equal(ids(q), "abc");
  assert.equal(currentTrack(q)?.id, "c");
  assert.equal(replaceQueue(q, [], 0).index, -1);
});

test("next walks forward, then stops at the end when a song ends by itself", () => {
  let q = replaceQueue(emptyQueue(), abc, 0);
  let step = advance(q, true);
  assert.equal(step.action, "play");
  assert.equal(currentTrack(step.state)?.id, "b");
  q = step.state;
  q = advance(q, true).state;
  assert.equal(currentTrack(q)?.id, "c");
  step = advance(q, true);
  assert.equal(step.action, "stop");
  assert.equal(currentTrack(step.state)?.id, "c");
});

test("pressing Next at the end wraps to the first song", () => {
  const q = replaceQueue(emptyQueue(), abc, 2);
  const step = advance(q, false);
  assert.equal(step.action, "play");
  assert.equal(currentTrack(step.state)?.id, "a");
});

test("repeat all wraps when a song ends; repeat one replays it", () => {
  let q = cycleRepeat(replaceQueue(emptyQueue(), abc, 2));
  assert.equal(q.repeat, "all");
  assert.equal(currentTrack(advance(q, true).state)?.id, "a");
  q = cycleRepeat(q);
  assert.equal(q.repeat, "one");
  const auto = advance(q, true);
  assert.equal(auto.action, "restart");
  assert.equal(currentTrack(auto.state)?.id, "c");
  // A manual Next still moves on, even with repeat one.
  assert.equal(advance(q, false).action, "play");
  assert.equal(cycleRepeat(q).repeat, "off");
});

test("a single song with repeat off stops when it ends and restarts on Next", () => {
  const q = replaceQueue(emptyQueue(), [t("a")], 0);
  assert.equal(advance(q, true).action, "stop");
  assert.equal(advance(q, false).action, "restart");
});

test("previous restarts after 3 seconds, otherwise goes back", () => {
  const q = replaceQueue(emptyQueue(), abc, 1);
  assert.equal(retreat(q, 10).action, "restart");
  const back = retreat(q, 1);
  assert.equal(back.action, "play");
  assert.equal(currentTrack(back.state)?.id, "a");
  // At the very start with repeat off it just restarts.
  assert.equal(retreat(back.state, 0).action, "restart");
  // With repeat all it wraps to the last song.
  const wrap = retreat(cycleRepeat(back.state), 0);
  assert.equal(wrap.action, "play");
  assert.equal(currentTrack(wrap.state)?.id, "c");
});

test("shuffle plays every song once before stopping, using the random source it is given", () => {
  const rng = () => 0; // always picks the first unplayed song
  let q = toggleShuffle(replaceQueue(emptyQueue(), abc, 1));
  assert.equal(q.shuffle, true);
  const seen = [currentTrack(q)!.id];
  for (let i = 0; i < 2; i++) {
    const s = advance(q, true, rng);
    assert.equal(s.action, "play");
    q = s.state;
    seen.push(currentTrack(q)!.id);
  }
  assert.deepEqual(seen.slice().sort(), ["a", "b", "c"]);
  assert.equal(advance(q, true, rng).action, "stop");
  // Repeat all starts a fresh pass on a different song.
  const again = advance(cycleRepeat(q), true, rng);
  assert.equal(again.action, "play");
  assert.notEqual(currentTrack(again.state)?.id, currentTrack(q)?.id);
});

test("previous in shuffle goes back to the song that actually played", () => {
  const rng = () => 0.99; // picks the last unplayed song
  let q = toggleShuffle(replaceQueue(emptyQueue(), abc, 0));
  q = advance(q, false, rng).state;
  assert.equal(currentTrack(q)?.id, "c");
  const back = retreat(q, 0);
  assert.equal(back.action, "play");
  assert.equal(currentTrack(back.state)?.id, "a");
});

test("enqueue appends new songs only and starts an empty queue at the first one", () => {
  let q = enqueue(emptyQueue(), [t("a"), t("b")]);
  assert.equal(q.index, 0);
  q = enqueue(q, [t("b"), t("c")]);
  assert.equal(ids(q), "abc");
  assert.equal(enqueue(q, [t("c")]), q);
});

test("play next puts a song right after the current one without changing what is playing", () => {
  let q = replaceQueue(emptyQueue(), [t("a"), t("b"), t("c"), t("d")], 1);
  q = enqueueNext(q, t("d"));
  assert.equal(ids(q), "abdc");
  assert.equal(currentTrack(q)?.id, "b");
  q = enqueueNext(q, t("a"));
  assert.equal(ids(q), "badc");
  assert.equal(currentTrack(q)?.id, "b");
  assert.equal(q.index, 0);
});

test("removing songs keeps the current song stable", () => {
  let q = replaceQueue(emptyQueue(), [t("a"), t("b"), t("c"), t("d")], 2);
  q = removeAt(q, 0);
  assert.equal(ids(q), "bcd");
  assert.equal(currentTrack(q)?.id, "c");
  q = removeAt(q, 1); // the current one: the next song slides in
  assert.equal(ids(q), "bd");
  assert.equal(currentTrack(q)?.id, "d");
  q = removeAt(q, 1); // removing the last-and-current clamps back
  assert.equal(currentTrack(q)?.id, "b");
  q = removeAt(q, 0);
  assert.equal(q.index, -1);
  assert.equal(removeAt(q, 5), q);
});

test("moving an entry keeps the same song current", () => {
  let q = replaceQueue(emptyQueue(), abc, 0);
  q = moveItem(q, 0, 2);
  assert.equal(ids(q), "bca");
  assert.equal(currentTrack(q)?.id, "a");
  assert.equal(moveItem(q, 0, 9), q);
  assert.equal(clearQueue(q).index, -1);
});

test("jumpTo picks a song and records history for shuffle", () => {
  const q = jumpTo(replaceQueue(emptyQueue(), abc, 0), 2);
  assert.equal(currentTrack(q)?.id, "c");
  assert.deepEqual(q.history, ["a"]);
  assert.equal(jumpTo(q, 9), q);
});

test("saved queue restores by id, dropping songs that are gone", () => {
  const q0 = cycleRepeat(replaceQueue(emptyQueue(), abc, 1));
  const saved = JSON.parse(JSON.stringify(snapshot(q0)));
  const back = restore(saved, [t("a"), t("b"), t("c")]);
  assert.equal(ids(back), "abc");
  assert.equal(currentTrack(back)?.id, "b");
  assert.equal(back.repeat, "all");
  const gone = restore(saved, [t("a"), t("c")]);
  assert.equal(ids(gone), "ac");
  assert.equal(currentTrack(gone)?.id, "a");
  assert.equal(restore(saved, []).items.length, 0);
  assert.equal(restore("junk", abc).items.length, 0);
  assert.equal(restore({ ids: [1, "a"], index: "x", repeat: "bad" }, abc).repeat, "off");
});
