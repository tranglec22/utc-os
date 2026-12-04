import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  DEVICE_PRIVATE_KEYS,
  STORE_PREFIX,
  appJsAgrees,
  applyImport,
  collectImportEntries,
  exportBackup,
} from "./shell-backup.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixturePath = join(root, "tests/fixtures/utcos-shell-backup-v1.json");
const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
const dataKeys = Object.keys(fixture.keys);

test("fixture uses the current backup format and has no credential keys", () => {
  assert.equal(fixture.format, BACKUP_FORMAT);
  assert.equal(fixture.version, BACKUP_VERSION);
  assert.ok(dataKeys.length >= 17, "expected every known data key in the fixture");
  for (const k of dataKeys) {
    assert.ok(k.startsWith(STORE_PREFIX), k);
    assert.equal(typeof fixture.keys[k], "string");
    JSON.parse(fixture.keys[k]);
    assert.ok(!DEVICE_PRIVATE_KEYS.includes(k), "fixture must not include " + k);
  }
  for (const suffix of [
    "world",
    "activeAgent",
    "agentBeforeCreative",
    "dockAgent",
    "today",
    "habits",
    "goals",
    "lessons",
    "chats",
    "leads",
    "skillRuns",
    "memories",
    "knowledge",
    "settings",
    "sauceDecisions",
    "sauceProject",
    "voicePersona",
  ]) {
    assert.ok(fixture.keys[STORE_PREFIX + suffix], "missing " + suffix);
  }
  assert.equal(fixture.keys[STORE_PREFIX + "aiKey"], undefined);
  assert.equal(fixture.keys[STORE_PREFIX + "coreKey"], undefined);
});

test("import then export round-trips every fixture key and value", () => {
  const storage = {};
  const result = applyImport(storage, fixture);
  assert.equal(result.changed, true);
  assert.equal(result.imported, dataKeys.length);
  for (const k of dataKeys) {
    assert.equal(storage[k], fixture.keys[k], k);
  }

  const exported = exportBackup(storage, "2026-12-04T15:00:00.000Z");
  assert.equal(exported.format, BACKUP_FORMAT);
  assert.equal(exported.version, BACKUP_VERSION);
  assert.deepEqual(Object.keys(exported.keys).sort(), dataKeys.sort());
  for (const k of dataKeys) {
    assert.equal(exported.keys[k], fixture.keys[k], k);
  }

  const again = {};
  applyImport(again, exported);
  assert.deepEqual(again, storage);
});

test("import keeps this device's credentials and never writes backup credentials", () => {
  const storage = {
    [STORE_PREFIX + "world"]: "\"lilwiznap\"",
    [STORE_PREFIX + "today"]: "\"old\"",
    [STORE_PREFIX + "aiKey"]: "\"device-openai-key\"",
    [STORE_PREFIX + "aiVerified"]: "{\"ok\":true}",
    [STORE_PREFIX + "coreKey"]: "\"device-core-key\"",
    [STORE_PREFIX + "coreVerified"]: "{\"ok\":false}",
  };

  const poisoned = {
    ...fixture,
    keys: {
      ...fixture.keys,
      [STORE_PREFIX + "aiKey"]: "\"should-never-import\"",
      [STORE_PREFIX + "coreKey"]: "\"should-never-import\"",
      "other:ignored": "\"nope\"",
      [STORE_PREFIX + "broken"]: "not-json",
    },
  };

  const collected = collectImportEntries(poisoned);
  assert.equal(collected.ok, true);
  assert.ok(!collected.entries.includes(STORE_PREFIX + "aiKey"));
  assert.ok(!collected.entries.includes(STORE_PREFIX + "coreKey"));
  assert.ok(!collected.entries.includes("other:ignored"));
  assert.ok(!collected.entries.includes(STORE_PREFIX + "broken"));

  const result = applyImport(storage, poisoned);
  assert.equal(result.imported, dataKeys.length);
  assert.equal(storage[STORE_PREFIX + "aiKey"], "\"device-openai-key\"");
  assert.equal(storage[STORE_PREFIX + "aiVerified"], "{\"ok\":true}");
  assert.equal(storage[STORE_PREFIX + "coreKey"], "\"device-core-key\"");
  assert.equal(storage[STORE_PREFIX + "coreVerified"], "{\"ok\":false}");
  assert.equal(storage[STORE_PREFIX + "world"], fixture.keys[STORE_PREFIX + "world"]);
  assert.equal(storage[STORE_PREFIX + "today"], fixture.keys[STORE_PREFIX + "today"]);
  assert.equal(storage["other:ignored"], undefined);

  const exported = exportBackup(storage);
  for (const k of DEVICE_PRIVATE_KEYS) {
    assert.equal(exported.keys[k], undefined, "export must omit " + k);
  }
  for (const k of dataKeys) {
    assert.equal(exported.keys[k], fixture.keys[k], k);
  }
});

test("rejected or cancelled imports leave storage unchanged", () => {
  const original = { [STORE_PREFIX + "world"]: "\"up2code\"" };
  const storage = { ...original };
  assert.equal(applyImport(storage, { format: "nope", keys: {} }).reason, "bad-format");
  assert.deepEqual(storage, original);
  assert.equal(applyImport(storage, fixture, { confirmed: false }).reason, "cancelled");
  assert.deepEqual(storage, original);
  assert.equal(
    applyImport(storage, { format: BACKUP_FORMAT, keys: { "x": "1" } }).reason,
    "empty"
  );
  assert.deepEqual(storage, original);
});

test("assets/app.js still contains the same export and import rules", () => {
  const source = readFileSync(join(root, "assets/app.js"), "utf8");
  const agreement = appJsAgrees(source);
  assert.deepEqual(agreement.missing, []);
  assert.equal(agreement.ok, true);
});
