import { test } from "node:test";
import assert from "node:assert/strict";
import { id3TagLength, readId3 } from "./id3.ts";

const enc = (s: string) => new TextEncoder().encode(s);
function syncsafe(n: number) {
  return [(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f];
}
function u32(n: number) {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
}
function frame(id: string, body: number[], major: 3 | 4) {
  return [...enc(id), ...(major === 4 ? syncsafe(body.length) : u32(body.length)), 0, 0, ...body];
}
function tag(frames: number[][], major: 3 | 4, padding = 8) {
  const body = frames.flat();
  const size = body.length + padding;
  return new Uint8Array([0x49, 0x44, 0x33, major, 0, 0, ...syncsafe(size), ...body, ...new Array(padding).fill(0)]);
}
const text = (s: string, encoding = 3) => [encoding, ...enc(s)];
const utf16 = (s: string) => [1, 0xff, 0xfe, ...Array.from(s).flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])];
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4];

test("reads title, artist and album from v2.3 and v2.4 tags", () => {
  for (const major of [3, 4] as const) {
    const t = tag([frame("TIT2", text("Cosmic Drip"), major), frame("TPE1", text("Lil Wiz-Nap"), major), frame("TALB", text("Inside the Dojo"), major)], major);
    const r = readId3(t);
    assert.equal(r.title, "Cosmic Drip");
    assert.equal(r.artist, "Lil Wiz-Nap");
    assert.equal(r.album, "Inside the Dojo");
    assert.equal(id3TagLength(t), t.length);
  }
});

test("reads UTF-16 text and the embedded cover picture", () => {
  const apic = [0, ...enc("image/jpeg"), 0, 3, ...enc("front"), 0, ...JPEG];
  const t = tag([frame("TIT2", utf16("Ünï"), 3), frame("APIC", apic, 3)], 3);
  const r = readId3(t);
  assert.equal(r.title, "Ünï");
  assert.equal(r.picture?.mime, "image/jpeg");
  assert.deepEqual(Array.from(r.picture!.data), JPEG);
});

test("rejects non-image pictures and survives junk or truncated data", () => {
  const apic = [0, ...enc("text/html"), 0, 3, 0, ...enc("<script>")];
  assert.equal(readId3(tag([frame("APIC", apic, 3)], 3)).picture, undefined);
  assert.deepEqual(readId3(new Uint8Array([1, 2, 3])), {});
  assert.deepEqual(readId3(enc("not an id3 tag at all")), {});
  const t = tag([frame("TIT2", text("Cut off"), 3)], 3);
  assert.doesNotThrow(() => readId3(t.subarray(0, 14)));
  assert.equal(id3TagLength(new Uint8Array([0x49, 0x44, 0x33, 2, 0, 0, 0, 0, 0, 0])), 0);
});
