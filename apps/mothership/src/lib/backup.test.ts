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
