"use client";

import { useEffect, useState } from "react";

/**
 * Where does this room save? Asked of the server, never assumed.
 * "database" only when the server actually opened its database. Otherwise "device".
 */
export type StorageStatus =
  | { state: "checking" }
  | { state: "database"; detail: string }
  | { state: "device"; reason: string };

export async function fetchStorageStatus(): Promise<StorageStatus> {
  try {
    const res = await fetch("/api/storage/status", { cache: "no-store", credentials: "same-origin" });
    if (!res.ok) return { state: "device", reason: "Could not reach the server to check for a database." };
    const body = (await res.json()) as { mode?: string; connected?: boolean; detail?: string; reason?: string };
    if (body.mode === "database" && body.connected === true) {
      return { state: "database", detail: body.detail ?? "" };
    }
    return { state: "device", reason: body.reason ?? "No database is connected." };
  } catch {
    return { state: "device", reason: "Could not reach the server to check for a database." };
  }
}

export function useStorageStatus(): StorageStatus {
  const [status, setStatus] = useState<StorageStatus>({ state: "checking" });
  useEffect(() => {
    let live = true;
    void fetchStorageStatus().then((next) => {
      if (live) setStatus(next);
    });
    return () => {
      live = false;
    };
  }, []);
  return status;
}

export type Place = "checking" | "database" | "device" | "device-fallback";

export function placeLabel(place: Place): string {
  if (place === "database") return "Saved to database";
  if (place === "checking") return "Checking where this saves…";
  return "Saved on this device";
}

export async function apiJson<T>(
  url: string,
  init?: { method?: string; body?: unknown },
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string; message: string }> {
  try {
    const res = await fetch(url, {
      method: init?.method ?? "GET",
      cache: "no-store",
      credentials: "same-origin",
      headers: init?.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: String(data.error ?? "request-failed"),
        message: String(data.message ?? data.reason ?? "The request failed."),
      };
    }
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, status: 0, error: "network", message: "Could not reach the server." };
  }
}
