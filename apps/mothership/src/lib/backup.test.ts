import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  DEVICE_PRIVATE_KEYS,
  LEGACY_PREFIX,
  STORE_PREFIX,
  applyImport,
  buildBackup,
  collectImportEntries,
  mothershipKey,
} from "./backup.ts";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const fixturePath = join(repoRoot, "tests/fixtures/utcos-shell-backup-v1.json");
const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as {
  format: string;
  version: number;
  keys: Record<string, string>;
};
const dataKeys = Object.keys(fixture.keys);

test("fixture is a credential-free utcos-shell backup", () => {
  assert.equal(fixture.format, BACKUP_FORMAT);
  assert.equal(fixture.version, BACKUP_VERSION);
  assert.ok(dataKeys.length >= 17);
  for (const key of dataKeys) {
    assert.ok(key.startsWith(LEGACY_PREFIX), key);
    assert.ok(!DEVICE_PRIVATE_KEYS.includes(key), key);
    JSON.parse(fixture.keys[key]);
  }
});

test("importer copies every data key into the mothership store and skips credentials", () => {
  const storage: Record<string, string> = {
    [LEGACY_PREFIX + "aiKey"]: "\"stay-on-device\"",
    [STORE_PREFIX + "world"]: "\"lilwiznap\"",
  };
  const poisoned = {
    ...fixture,
    keys: {
      ...fixture.keys,
      [LEGACY_PREFIX + "aiKey"]: "\"should-never-import\"",
      [LEGACY_PREFIX + "coreKey"]: "\"should-never-import\"",
    },
  };
  const collected = collectImportEntries(poisoned);
  assert.equal(collected.ok, true);
  assert.ok(!collected.entries.includes(LEGACY_PREFIX + "aiKey"));

  const result = applyImport(storage, poisoned, { confirmed: true });
  assert.equal(result.imported, dataKeys.length);
  for (const key of dataKeys) {
    assert.equal(storage[mothershipKey(key)], fixture.keys[key], key);
  }
  assert.equal(storage[LEGACY_PREFIX + "aiKey"], "\"stay-on-device\"");
  assert.equal(storage[LEGACY_PREFIX + "coreKey"], undefined);
  assert.equal(storage[mothershipKey(LEGACY_PREFIX + "aiKey")], undefined);
});

test("cancelled or invalid imports change nothing", () => {
  const original = { [STORE_PREFIX + "world"]: "\"up2code\"" };
  const storage = { ...original };
  assert.equal(applyImport(storage, { format: "nope", keys: {} }).reason, "bad-format");
  assert.deepEqual(storage, original);
  assert.equal(applyImport(storage, fixture, { confirmed: false }).reason, "cancelled");
  assert.deepEqual(storage, original);
});

test("buildBackup exports device data and the result imports cleanly (round trip)", () => {
  const store: Record<string, string> = {
    [STORE_PREFIX + "today"]: JSON.stringify({ focus: "x" }),
    [STORE_PREFIX + "habits"]: "{broken",
    [STORE_PREFIX + "aiKey"]: JSON.stringify("never"),
    "unrelated": "1",
  };
  const backup = buildBackup((k) => store[k] ?? null, {
    [LEGACY_PREFIX + "goals"]: JSON.stringify([{ name: "g" }]),
    [LEGACY_PREFIX + "aiKey"]: JSON.stringify("never"),
    "other:key": '"x"',
  });
  assert.deepEqual(Object.keys(backup.keys).sort(), [LEGACY_PREFIX + "goals", LEGACY_PREFIX + "today"]);
  const collected = collectImportEntries(backup);
  assert.equal(collected.ok, true);
  const target: Record<string, string> = {};
  applyImport(target, backup);
  assert.equal(target[STORE_PREFIX + "today"], JSON.stringify({ focus: "x" }));
  assert.equal(target[STORE_PREFIX + "goals"], JSON.stringify([{ name: "g" }]));
});

test("database documents win over the device copy in an export", () => {
  const backup = buildBackup(
    (k) => (k === STORE_PREFIX + "today" ? JSON.stringify({ focus: "device" }) : null),
    { [LEGACY_PREFIX + "today"]: JSON.stringify({ focus: "database" }) },
  );
  assert.equal(backup.keys[LEGACY_PREFIX + "today"], JSON.stringify({ focus: "database" }));
});
