"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AGENTS } from "./agents";
import { getItem, setItem } from "./store";
import { apiJson, fetchStorageStatus, type Place } from "./storage-client";
import { CREW_STATES_SETTABLE } from "./data/entities";
import type { CrewRecord } from "./data/crew";

/**
 * Bot City. The roster (names, roles, portraits) is part of the app. What is saved is each agent's
 * state and note: in the database when one is connected, otherwise on this device.
 * Nobody here is ever "available" or "busy": no agent runtime exists and no AI is connected.
 */

const DEVICE_KEY = "agent-offices";

export type CrewView = {
  slug: string;
  name: string;
  initials: string;
  kind: "core" | "specialist";
  role: string;
  portraitStatus: string;
  status: string;
  summary: string;
  rev: string;
  /** True when this agent has a row in the database. */
  saved: boolean;
};

type DeviceOffice = { status?: string; summary?: string };
type DeviceMap = Record<string, DeviceOffice>;

function readDevice(): DeviceMap {
  const raw = getItem<unknown>(DEVICE_KEY, {});
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as DeviceMap) : {};
}

function viewFor(slug: string, db: CrewRecord | undefined, device: DeviceOffice | undefined): CrewView {
  const agent = AGENTS.find((a) => a.id === slug)!;
  const base = { slug, name: agent.name, initials: agent.initials, kind: agent.kind, role: agent.role, portraitStatus: agent.portraitStatus };
  if (db) return { ...base, status: db.status, summary: db.summary, rev: db.rev, saved: true };
  const status = device?.status && (CREW_STATES_SETTABLE as readonly string[]).includes(device.status) ? device.status : "offline";
  return { ...base, status, summary: device?.summary ?? "", rev: "device", saved: false };
}

export type Crew = {
  mode: "checking" | "database" | "device";
  loading: boolean;
  place: Place;
  note: string;
  items: CrewView[];
  notSaved: number;
  busy: boolean;
  error: string;
  deviceCount: number;
  update: (slug: string, changes: { status?: string; summary?: string }) => Promise<boolean>;
  seed: () => Promise<void>;
  copyDevice: () => Promise<void>;
};

export function useCrew(): Crew {
  const [mode, setMode] = useState<Crew["mode"]>("checking");
  const [place, setPlace] = useState<Place>("checking");
  const [note, setNote] = useState("");
  const [rows, setRows] = useState<CrewRecord[]>([]);
  const [device, setDevice] = useState<DeviceMap>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const modeRef = useRef<Crew["mode"]>("checking");
  const rowsRef = useRef<CrewRecord[]>([]);

  const loadDb = useCallback(async (): Promise<boolean> => {
    const res = await apiJson<{ items: CrewRecord[] }>("/api/crew");
    if (!res.ok) {
      modeRef.current = "device";
      setMode("device");
      setPlace("device-fallback");
      setNote(`The database did not answer (${res.message}). Showing this device only.`);
      return false;
    }
    rowsRef.current = res.data.items;
    setRows(res.data.items);
    setPlace("database");
    return true;
  }, []);

  useEffect(() => {
    let live = true;
    void (async () => {
      const status = await fetchStorageStatus();
      if (!live) return;
      setDevice(readDevice());
      if (status.state === "database") {
        modeRef.current = "database";
        setMode("database");
        setNote(status.detail);
        await loadDb();
        return;
      }
      modeRef.current = "device";
      setMode("device");
      setPlace("device");
      setNote(status.state === "device" ? status.reason : "");
    })();
    return () => {
      live = false;
    };
  }, [loadDb]);

  const items = AGENTS.map((a) =>
    viewFor(a.id, mode === "database" || place === "database" ? rows.find((r) => r.slug === a.id) : undefined, device[a.id]),
  );

  const update = useCallback(
    async (slug: string, changes: { status?: string; summary?: string }) => {
      setBusy(true);
      setError("");
      try {
        if (modeRef.current === "database") {
          const current = rowsRef.current.find((r) => r.slug === slug);
          if (!current) {
            setError("That agent is not in the database yet. Add the crew first.");
            return false;
          }
          const res = await apiJson<{ item: CrewRecord }>(`/api/crew/${slug}`, { method: "PATCH", body: { changes, expectedRev: current.rev } });
          if (!res.ok) {
            if (res.status === 409) {
              setError("This changed somewhere else, so it was not saved. The crew was reloaded.");
              await loadDb();
            } else setError(`Not saved to the database: ${res.message}`);
            return false;
          }
          rowsRef.current = rowsRef.current.map((r) => (r.slug === slug ? res.data.item : r));
          setRows(rowsRef.current);
          setPlace("database");
          setNote("Saved just now.");
          return true;
        }
        if (changes.status !== undefined && !(CREW_STATES_SETTABLE as readonly string[]).includes(changes.status)) {
          setError("An agent can only be marked offline, paused or retired. Available and busy need a real agent runtime, which is not built.");
          return false;
        }
        const next = { ...readDevice(), [slug]: { ...readDevice()[slug], ...changes } };
        if (!setItem(DEVICE_KEY, next)) {
          setError("This browser would not let the app store it. Not saved.");
          return false;
        }
        setDevice(next);
        return true;
      } finally {
        setBusy(false);
      }
    },
    [loadDb],
  );

  const seed = useCallback(async () => {
    setBusy(true);
    setError("");
    const res = await apiJson<{ added: number; existing: number }>("/api/crew/seed", { method: "POST", body: {} });
    if (res.ok) {
      setNote(`Added ${res.data.added} agent${res.data.added === 1 ? "" : "s"} to the database, all offline.`);
      await loadDb();
    } else setError(`Not saved to the database: ${res.message}`);
    setBusy(false);
  }, [loadDb]);

  const copyDevice = useCallback(async () => {
    setBusy(true);
    setError("");
    const map = readDevice();
    const payload = Object.keys(map)
      .filter((slug) => AGENTS.some((a) => a.id === slug))
      .map((slug) => ({ slug, status: map[slug].status ?? "offline", summary: map[slug].summary ?? "" }));
    const res = await apiJson<{ copied: number; skipped: number }>("/api/crew/copy", { method: "POST", body: { items: payload } });
    if (res.ok) {
      setNote(
        `Copied ${res.data.copied} to the database${res.data.skipped ? `, ${res.data.skipped} skipped (already in the database)` : ""}. The copies on this device were left in place.`,
      );
      await loadDb();
    } else setError(`Copy failed: ${res.message}`);
    setBusy(false);
  }, [loadDb]);

  const deviceCount = Object.keys(device).filter((slug) => AGENTS.some((a) => a.id === slug)).length;
  const notSaved = items.filter((i) => !i.saved).length;
  return { mode, loading: mode === "checking", place, note, items, notSaved, busy, error, deviceCount, update, seed, copyDevice };
}
