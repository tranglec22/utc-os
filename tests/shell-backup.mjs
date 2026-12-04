/**
 * Faithful copy of the UTC.OS shell backup export / import rules in
 * assets/app.js (wireDataControl, DEVICE_PRIVATE_KEYS).
 *
 * This file does not change the app. If app.js rules change, the
 * round-trip test fails until this copy is updated to match.
 */

export const STORE_PREFIX = "utcos-shell:";
export const BACKUP_FORMAT = "utcos-shell-backup";
export const BACKUP_VERSION = 1;

export const DEVICE_PRIVATE_KEYS = [
  STORE_PREFIX + "aiKey",
  STORE_PREFIX + "aiVerified",
  STORE_PREFIX + "coreKey",
  STORE_PREFIX + "coreVerified",
];

export function isObj(v) {
  return v && typeof v === "object" && !Array.isArray(v);
}

/** Same filter as the Export backup click handler. storage is key -> string. */
export function exportBackup(storage, exportedAt = new Date().toISOString()) {
  const keys = {};
  for (const k of Object.keys(storage)) {
    if (k.indexOf(STORE_PREFIX) !== 0) continue;
    if (DEVICE_PRIVATE_KEYS.indexOf(k) >= 0) continue;
    keys[k] = storage[k];
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    note: "UTC.OS reconstruction shell — local device data only. Not live utc-os-app.",
    exportedAt,
    keys,
  };
}

/** Same acceptance rules as the Import backup file reader. */
export function collectImportEntries(payload) {
  if (!isObj(payload) || payload.format !== BACKUP_FORMAT || !isObj(payload.keys)) {
    return { ok: false, reason: "bad-format", entries: [] };
  }
  const entries = Object.keys(payload.keys).filter((k) => {
    if (k.indexOf(STORE_PREFIX) !== 0) return false;
    if (DEVICE_PRIVATE_KEYS.indexOf(k) >= 0) return false;
    const v = payload.keys[k];
    if (typeof v !== "string") return false;
    try {
      JSON.parse(v);
      return true;
    } catch {
      return false;
    }
  });
  if (!entries.length) {
    return { ok: false, reason: "empty", entries: [] };
  }
  return { ok: true, entries };
}

/**
 * Apply a confirmed import to a key/value map, matching app.js:
 * save this device's credential keys, clear utcos-shell: keys,
 * put credentials back, then write accepted backup entries.
 */
export function applyImport(storage, payload, { confirmed = true } = {}) {
  const collected = collectImportEntries(payload);
  if (!collected.ok) {
    return { changed: false, reason: collected.reason, imported: 0 };
  }
  if (!confirmed) {
    return { changed: false, reason: "cancelled", imported: 0 };
  }

  const keep = DEVICE_PRIVATE_KEYS.map((k) => [k, Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null]);
  for (const k of Object.keys(storage)) {
    if (k.indexOf(STORE_PREFIX) === 0) delete storage[k];
  }
  for (const [k, v] of keep) {
    if (v != null) storage[k] = v;
  }
  for (const k of collected.entries) {
    storage[k] = payload.keys[k];
  }
  return { changed: true, imported: collected.entries.length, entries: collected.entries };
}

/** Confirm assets/app.js still contains the same rules this module copies. */
export function appJsAgrees(source) {
  const missing = [];
  const needles = [
    'const STORE_PREFIX = "utcos-shell:";',
    'format: "utcos-shell-backup"',
    'STORE_PREFIX + "aiKey"',
    'STORE_PREFIX + "aiVerified"',
    'STORE_PREFIX + "coreKey"',
    'STORE_PREFIX + "coreVerified"',
    "if (DEVICE_PRIVATE_KEYS.indexOf(k) >= 0) return;",
    "if (k.indexOf(STORE_PREFIX) !== 0) return false;",
    "if (DEVICE_PRIVATE_KEYS.indexOf(k) >= 0) return false;",
    "if (typeof v !== \"string\") return false;",
    "JSON.parse(v)",
    "store.clearAll();",
  ];
  for (const n of needles) {
    if (!source.includes(n)) missing.push(n);
  }
  return { ok: missing.length === 0, missing };
}
