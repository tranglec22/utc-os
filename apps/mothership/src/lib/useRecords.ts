"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getItem, setItem } from "./store";
import { apiJson, fetchStorageStatus, type Place } from "./storage-client";
import { validateCreate, validatePatch, type Entity, type EntityRecord } from "./data/entities";
import { DataError } from "./data/errors";

/**
 * The record rooms (Agent Board, Mission Control, Inbox, Workflows, Files).
 * With a database connected, every change goes through /api/records/<entity>. Without one the same
 * records are kept on this device. The label says which, and a failed database write is shown as a
 * failure: it is never quietly turned into a device save.
 */

const DEVICE_KEY: Record<Entity, string> = {
  tasks: "board-tasks",
  missions: "missions",
  inbox: "inbox",
  workflows: "workflow-drafts",
  files: "file-index",
  approvals: "approval-requests",
  skills: "skill-drafts",
  watchers: "watch-list",
};

type Mode = "checking" | "database" | "device";

export type Records<R extends EntityRecord> = {
  mode: Mode;
  loading: boolean;
  place: Place;
  note: string;
  items: R[];
  busy: boolean;
  error: string;
  deviceCount: number;
  create: (draft: Record<string, unknown>) => Promise<boolean>;
  update: (id: string, changes: Record<string, unknown>) => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
  copyDevice: () => Promise<void>;
};

function newDeviceId(): string {
  const rand = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2);
  return `dev-${rand}`;
}

function readDevice<R>(entity: Entity): R[] {
  const raw = getItem<unknown>(DEVICE_KEY[entity], []);
  return Array.isArray(raw) ? (raw as R[]) : [];
}

function sortNewest<R extends EntityRecord>(items: R[]): R[] {
  return [...items].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

function messageOf(error: unknown): string {
  return error instanceof DataError ? error.message : "That could not be saved.";
}

export function useRecords<R extends EntityRecord>(entity: Entity): Records<R> {
  const [mode, setMode] = useState<Mode>("checking");
  const [place, setPlace] = useState<Place>("checking");
  const [note, setNote] = useState("");
  const [items, setItems] = useState<R[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [deviceCount, setDeviceCount] = useState(0);
  const modeRef = useRef<Mode>("checking");

  const loadDb = useCallback(async (): Promise<boolean> => {
    const res = await apiJson<{ items: R[] }>(`/api/records/${entity}`);
    if (!res.ok) {
      modeRef.current = "device";
      setMode("device");
      setPlace("device-fallback");
      setNote(`The database did not answer (${res.message}). Showing this device only.`);
      setItems(sortNewest(readDevice<R>(entity)));
      return false;
    }
    setItems(res.data.items);
    setPlace("database");
    return true;
  }, [entity]);

  useEffect(() => {
    let live = true;
    void (async () => {
      const status = await fetchStorageStatus();
      if (!live) return;
      const device = readDevice<R>(entity);
      setDeviceCount(device.length);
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
      setItems(sortNewest(device));
    })();
    return () => {
      live = false;
    };
  }, [entity, loadDb]);

  const create = useCallback(
    async (draft: Record<string, unknown>) => {
      setBusy(true);
      setError("");
      try {
        if (modeRef.current === "database") {
          const res = await apiJson<{ item: R }>(`/api/records/${entity}`, { method: "POST", body: draft });
          if (!res.ok) {
            setError(`Not saved to the database: ${res.message}`);
            return false;
          }
          setItems((prev) => [res.data.item, ...prev]);
          setPlace("database");
          setNote("Saved just now.");
          return true;
        }
        const fields = validateCreate(entity, draft);
        const record = { id: newDeviceId(), ...fields, createdAt: new Date().toISOString(), rev: "device" } as unknown as R;
        // Shape differences between the database record and the device record are handled per entity.
        const normalized = deviceShape(entity, record);
        const next = [...readDevice<R>(entity), normalized];
        if (!setItem(DEVICE_KEY[entity], next)) {
          setError("This browser would not let the app store it. Not saved.");
          return false;
        }
        setItems(sortNewest(next));
        setDeviceCount(next.length);
        return true;
      } catch (e) {
        setError(messageOf(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [entity],
  );

  const update = useCallback(
    async (id: string, changes: Record<string, unknown>) => {
      setBusy(true);
      setError("");
      try {
        if (modeRef.current === "database") {
          const current = items.find((i) => i.id === id);
          const res = await apiJson<{ item: R }>(`/api/records/${entity}/${id}`, {
            method: "PATCH",
            body: { changes, expectedRev: current?.rev },
          });
          if (!res.ok) {
            if (res.status === 409) {
              setError("This changed somewhere else, so it was not saved. The list was reloaded.");
              await loadDb();
            } else {
              setError(`Not saved to the database: ${res.message}`);
            }
            return false;
          }
          setItems((prev) => prev.map((i) => (i.id === id ? res.data.item : i)));
          setPlace("database");
          setNote("Saved just now.");
          return true;
        }
        const patch = validatePatch(entity, changes);
        const next = readDevice<R>(entity).map((r) => (r.id === id ? applyDevicePatch(entity, r, patch) : r));
        if (!setItem(DEVICE_KEY[entity], next)) {
          setError("This browser would not let the app store it. Not saved.");
          return false;
        }
        setItems(sortNewest(next));
        return true;
      } catch (e) {
        setError(messageOf(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [entity, items, loadDb],
  );

  const remove = useCallback(
    async (id: string) => {
      setBusy(true);
      setError("");
      try {
        if (entity === "approvals") {
          setError("Approval requests are kept for the record and cannot be deleted. Cancel one instead.");
          return false;
        }
        if (modeRef.current === "database") {
          const res = await apiJson<{ deleted: boolean }>(`/api/records/${entity}/${id}`, { method: "DELETE" });
          if (!res.ok) {
            setError(`Not deleted: ${res.message}`);
            return false;
          }
          setItems((prev) => prev.filter((i) => i.id !== id));
          return true;
        }
        const next = readDevice<R>(entity).filter((r) => r.id !== id);
        setItem(DEVICE_KEY[entity], next);
        setItems(sortNewest(next));
        setDeviceCount(next.length);
        return true;
      } finally {
        setBusy(false);
      }
    },
    [entity],
  );

  const copyDevice = useCallback(async () => {
    setBusy(true);
    setError("");
    const res = await apiJson<{ copied: number; skipped: number }>(`/api/records/${entity}/copy`, {
      method: "POST",
      body: { items: readDevice<R>(entity) },
    });
    if (res.ok) {
      setNote(
        `Copied ${res.data.copied} to the database${res.data.skipped ? `, ${res.data.skipped} skipped (already there${entity === "approvals" ? " or already decided on this device" : ""})` : ""}. The copies on this device were left in place.`,
      );
      await loadDb();
    } else {
      setError(`Copy failed: ${res.message}`);
    }
    setBusy(false);
  }, [entity, loadDb]);

  return { mode, loading: mode === "checking", place, note, items, busy, error, deviceCount, create, update, remove, copyDevice };
}

const slugOf = (name: unknown) =>
  String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Device records have the same fields the database returns, so screens render both the same way. */
function deviceShape<R extends EntityRecord>(entity: Entity, record: R): R {
  const r = record as unknown as Record<string, unknown>;
  if (entity === "inbox") return { ...r, sourceType: "manual" } as unknown as R;
  if (entity === "workflows") return { ...r, slug: slugOf(r.name), version: 1, enabled: false } as unknown as R;
  if (entity === "skills") return { ...r, slug: slugOf(r.name), version: 1, enabled: false } as unknown as R;
  // A new request is always pending, whatever the draft said.
  if (entity === "approvals") return { ...r, status: "pending", decidedBy: null, decidedAt: null, reason: "" } as unknown as R;
  if (entity === "watchers") return { ...r, enabled: false, lastRunAt: null } as unknown as R;
  return record;
}

function applyDevicePatch<R extends EntityRecord>(entity: Entity, record: R, patch: Record<string, unknown>): R {
  const current = record as unknown as Record<string, unknown>;
  // A decision is final, on the device too.
  if (entity === "approvals" && current.status !== "pending") return record;
  const next = { ...current, ...patch };
  if (entity === "workflows" && "steps" in patch) next.version = Number(next.version ?? 1) + 1;
  if (entity === "skills" && "instructions" in patch) next.version = Number(next.version ?? 1) + 1;
  if (entity === "approvals") {
    next.decidedAt = new Date().toISOString();
    // A decision made on a device is a note on that device. It authorizes nothing.
    next.decidedBy = patch.status === "approved" || patch.status === "rejected" ? "this device" : null;
  }
  return next as unknown as R;
}
