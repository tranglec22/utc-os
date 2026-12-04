import { STORE_PREFIX } from "./backup";

export function storeAvailable(): boolean {
  try {
    const t = STORE_PREFIX + "__test";
    window.localStorage.setItem(t, "1");
    window.localStorage.removeItem(t);
    return true;
  } catch {
    return false;
  }
}

export function getItem<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(STORE_PREFIX + key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function setItem(key: string, value: unknown): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(STORE_PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function writeRaw(legacyOrNewKey: string, raw: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(legacyOrNewKey, raw);
    return true;
  } catch {
    return false;
  }
}

export function readRaw(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
