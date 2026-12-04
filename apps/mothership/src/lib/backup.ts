/**
 * Faithful copy of the UTC.OS shell backup export / import rules in
 * assets/app.js (wireDataControl, DEVICE_PRIVATE_KEYS).
 * Used by the mothership importer. Credentials are never written.
 */

export const LEGACY_PREFIX = "utcos-shell:";
export const STORE_PREFIX = "utcos-mothership:";
export const BACKUP_FORMAT = "utcos-shell-backup";
export const BACKUP_VERSION = 1;

export const DEVICE_PRIVATE_KEYS = [
  LEGACY_PREFIX + "aiKey",
  LEGACY_PREFIX + "aiVerified",
  LEGACY_PREFIX + "coreKey",
  LEGACY_PREFIX + "coreVerified",
];

export const DATA_KEY_SUFFIXES = [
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
] as const;

export type BackupPayload = {
  format: string;
  version?: number;
  note?: string;
  exportedAt?: string;
  keys: Record<string, unknown>;
};

export function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function collectImportEntries(payload: unknown): {
  ok: boolean;
  reason?: string;
  entries: string[];
} {
  if (!isObj(payload) || payload.format !== BACKUP_FORMAT || !isObj(payload.keys)) {
    return { ok: false, reason: "bad-format", entries: [] };
  }
  const keys = payload.keys;
  const entries = Object.keys(keys).filter((k) => {
    if (!k.startsWith(LEGACY_PREFIX)) return false;
    if (DEVICE_PRIVATE_KEYS.includes(k)) return false;
    const v = keys[k];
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

/** Map a legacy utcos-shell: key onto the mothership store prefix. */
export function mothershipKey(legacyKey: string): string {
  if (legacyKey.startsWith(LEGACY_PREFIX)) {
    return STORE_PREFIX + legacyKey.slice(LEGACY_PREFIX.length);
  }
  return legacyKey;
}

/**
 * Apply a confirmed import into a key/value map.
 * Writes mothership keys. Never writes credential keys.
 * Does not delete existing utcos-shell: keys (preservation rule).
 */
export function applyImport(
  storage: Record<string, string>,
  payload: unknown,
  { confirmed = true }: { confirmed?: boolean } = {},
): { changed: boolean; reason?: string; imported: number; entries: string[] } {
  const collected = collectImportEntries(payload);
  if (!collected.ok) {
    return { changed: false, reason: collected.reason, imported: 0, entries: [] };
  }
  if (!confirmed) {
    return { changed: false, reason: "cancelled", imported: 0, entries: [] };
  }
  const keys = isObj(payload) && isObj(payload.keys) ? payload.keys : {};
  for (const k of collected.entries) {
    const v = keys[k];
    if (typeof v === "string") storage[mothershipKey(k)] = v;
  }
  return { changed: true, imported: collected.entries.length, entries: collected.entries };
}

export function parseBackupJson(text: string): { payload?: unknown; error?: string } {
  try {
    return { payload: JSON.parse(text) as unknown };
  } catch {
    return { error: "not-json" };
  }
}
