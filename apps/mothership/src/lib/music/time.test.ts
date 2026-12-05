import { test } from "node:test";
import assert from "node:assert/strict";
import { clampSeek, formatTime, fraction, spokenTime } from "./time.ts";

test("formatTime reads as m:ss and h:mm:ss and survives bad numbers", () => {
  assert.equal(formatTime(0), "0:00");
  assert.equal(formatTime(83.9), "1:23");
  assert.equal(formatTime(3725), "1:02:05");
  assert.equal(formatTime(NaN), "0:00");
  assert.equal(formatTime(-4), "0:00");
  assert.equal(formatTime(Infinity), "0:00");
});

test("spokenTime is readable for screen readers", () => {
  assert.equal(spokenTime(0), "0 seconds");
  assert.equal(spokenTime(1), "1 second");
  assert.equal(spokenTime(61), "1 minute 1 second");
  assert.equal(spokenTime(120), "2 minutes");
});

test("clampSeek keeps targets inside the song", () => {
  assert.equal(clampSeek(-5, 100), 0);
  assert.equal(clampSeek(500, 100), 100);
  assert.equal(clampSeek(42, 100), 42);
  assert.equal(clampSeek(42, NaN), 42);
  assert.equal(clampSeek(NaN, 100), 0);
});

test("fraction is 0 to 1 and safe when the length is unknown", () => {
  assert.equal(fraction(50, 100), 0.5);
  assert.equal(fraction(5, 0), 0);
  assert.equal(fraction(500, 100), 1);
  assert.equal(fraction(NaN, 100), 0);
});
