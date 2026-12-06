"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getItem, setItem } from "./store";
import { apiJson, fetchStorageStatus, type Place } from "./storage-client";
import { DataError } from "./data/errors";
import {
  batchReadiness,
  editItem,
  isNewId,
  mergeImport,
  opMove,
  opSchedule,
  opShift,
  opSkip,
  opTemplate,
  opTreatment,
  parseTrackList,
  removeItem,
  validateTemplate,
  type ReleaseBatch,
  type ReleaseItem,
  type ReleaseState,
} from "./release/core";

/**
 * The YouTube Release Queue in the browser. With a database connected every change goes to /api/release.
 * Without one, the same plan is kept on this device using the same functions. A decision made on a device
 * is only a note on that device. Nothing here, in either mode, uploads anything.
 */

const DEVICE_KEY = "release-queue";

export type ReleaseStatus = { manifestConfigured: boolean; youtubeReason: string };

export type Release = {
  mode: "checking" | "database" | "device";
  loading: boolean;
  place: Place;
  note: string;
  items: ReleaseItem[];
  batches: ReleaseBatch[];
  status: ReleaseStatus;
  busy: boolean;
  error: string;
  deviceCount: number;
  importText: (text: string, template: string) => Promise<boolean>;
  importManifest: (template: string) => Promise<boolean>;
  op: (body: Record<string, unknown>) => Promise<boolean>;
  updateItem: (id: string, changes: Record<string, unknown>) => Promise<boolean>;
  deleteItem: (id: string) => Promise<boolean>;
  decide: (batchId: string, decision: "approved" | "rejected") => Promise<boolean>;
  copyDevice: () => Promise<void>;
};

type Snapshot = ReleaseState & { rev: string };
const newId = () => `dev-${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2)}`;

function readDevice(): ReleaseState {
  const raw = getItem<unknown>(DEVICE_KEY, null) as Partial<ReleaseState> | null;
  if (!raw || !Array.isArray(raw.items) || !Array.isArray(raw.batches)) return { items: [], batches: [] };
  return { items: raw.items, batches: raw.batches };
}

/** Gives the new rows real ids and a device revision. */
function materialize(state: ReleaseState): ReleaseState {
  const now = new Date().toISOString();
  return {
    items: state.items.map((i) => (isNewId(i.id) ? { ...i, id: newId(), createdAt: now, rev: "device" } : { ...i, rev: "device" })),
    batches: state.batches.map((b) => (isNewId(b.id) ? { ...b, id: newId() } : b)),
  };
}

const messageOf = (e: unknown) => (e instanceof DataError ? e.message : "That could not be saved.");

export function useRelease(): Release {
  const [mode, setMode] = useState<Release["mode"]>("checking");
  const [place, setPlace] = useState<Place>("checking");
  const [note, setNote] = useState("");
  const [snap, setSnap] = useState<Snapshot>({ items: [], batches: [], rev: "" });
  const [status, setStatus] = useState<ReleaseStatus>({ manifestConfigured: false, youtubeReason: "The YouTube Data API is not connected, so nothing will upload." });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [deviceCount, setDeviceCount] = useState(0);
  const modeRef = useRef<Release["mode"]>("checking");
  const snapRef = useRef<Snapshot>(snap);
  const put = (s: Snapshot) => {
    snapRef.current = s;
    setSnap(s);
  };

  const loadDb = useCallback(async (): Promise<boolean> => {
    const res = await apiJson<Snapshot>("/api/release");
    if (!res.ok) {
      modeRef.current = "device";
      setMode("device");
      setPlace("device-fallback");
      setNote(`The database did not answer (${res.message}). Showing this device only.`);
      const d = readDevice();
      put({ ...d, rev: "device" });
      return false;
    }
    put(res.data);
    setPlace("database");
    return true;
  }, []);

  useEffect(() => {
    let live = true;
    void (async () => {
      const st = await fetchStorageStatus();
      if (!live) return;
      const device = readDevice();
      setDeviceCount(device.items.length);
      if (st.state === "database") {
        modeRef.current = "database";
        setMode("database");
        setNote(st.detail);
        const info = await apiJson<{ youtube: { reason?: string }; manifestConfigured: boolean }>("/api/release/status");
        if (info.ok && live) setStatus({ manifestConfigured: info.data.manifestConfigured, youtubeReason: info.data.youtube.reason ?? status.youtubeReason });
        await loadDb();
        return;
      }
      modeRef.current = "device";
      setMode("device");
      setPlace("device");
      setNote(st.state === "device" ? st.reason : "");
      put({ ...device, rev: "device" });
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadDb]);

  /** Runs one change in whichever mode we're in. `local` is the same function the server runs. */
  const run = useCallback(
    async (remote: () => Promise<{ ok: true; data: Snapshot & Record<string, unknown> } | { ok: false; status: number; message: string }>, local: (s: ReleaseState) => ReleaseState | null, okNote = "Saved just now.") => {
      setBusy(true);
      setError("");
      try {
        if (modeRef.current === "database") {
          const res = await remote();
          if (!res.ok) {
            if (res.status === 409) {
              setError(`${res.message} Nothing was changed. The queue was reloaded.`);
              await loadDb();
            } else setError(`Not saved to the database: ${res.message}`);
            return false;
          }
          put(res.data);
          setPlace("database");
          setNote(okNote);
          return true;
        }
        const next = local(snapRef.current);
        if (!next) return false;
        const state = materialize(next);
        if (!setItem(DEVICE_KEY, state)) {
          setError("This browser would not let the app store it. Not saved.");
          return false;
        }
        put({ ...state, rev: "device" });
        setDeviceCount(state.items.length);
        setNote(okNote);
        return true;
      } catch (e) {
        setError(messageOf(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [loadDb],
  );

  const importText = useCallback(
    (text: string, template: string) => {
      let summary = "";
      return run(
        () => apiJson<Snapshot & { created: number; updated: number }>("/api/release/import", { method: "POST", body: { text, template } }).then((r) => {
          if (r.ok) summary = `Imported ${r.data.created} new, ${r.data.updated} refreshed.`;
          return r as never;
        }),
        (s) => {
          const r = mergeImport(s, parseTrackList(text), validateTemplate(template || undefined));
          summary = `Imported ${r.created} new, ${r.updated} refreshed.`;
          return r.state;
        },
        "Imported.",
      ).then((ok) => {
        if (ok) setNote(summary);
        return ok;
      });
    },
    [run],
  );

  const importManifest = useCallback(
    (template: string) => {
      let summary = "";
      return run(
        () => apiJson<Snapshot & { created: number; updated: number }>("/api/release/import", { method: "POST", body: { source: "manifest", template } }).then((r) => {
          if (r.ok) summary = `Read the server manifest: ${r.data.created} new, ${r.data.updated} refreshed.`;
          return r as never;
        }),
        () => {
          setError("Reading the server manifest needs the database server. Paste the list instead.");
          return null;
        },
      ).then((ok) => {
        if (ok) setNote(summary);
        return ok;
      });
    },
    [run],
  );

  const op = useCallback(
    (body: Record<string, unknown>) => {
      let summary = "";
      return run(
        () => apiJson<Snapshot & { changed?: number; locked?: number }>("/api/release/ops", { method: "POST", body: { ...body, expectedRev: snapRef.current.rev } }).then((r) => {
          if (r.ok && r.data.changed !== undefined) summary = `Changed ${r.data.changed}${r.data.locked ? `, ${r.data.locked} left alone (batch decided)` : ""}.`;
          return r as never;
        }),
        (s) => {
          switch (body.op) {
            case "schedule": return opSchedule(s, body);
            case "shift": return opShift(s, body);
            case "move": return opMove(s, body);
            case "skip": return opSkip(s, body);
            case "template": return opTemplate(s, body);
            case "treatment": {
              const r = opTreatment(s, body);
              summary = `Changed ${r.changed}${r.locked ? `, ${r.locked} left alone (batch decided)` : ""}.`;
              return r.state;
            }
            default: throw new DataError(400, "op-invalid", "Unknown change.");
          }
        },
      ).then((ok) => {
        if (ok && summary) setNote(summary);
        return ok;
      });
    },
    [run],
  );

  const updateItem = useCallback(
    (id: string, changes: Record<string, unknown>) => {
      const current = snapRef.current.items.find((i) => i.id === id);
      return run(
        () => apiJson<Snapshot>(`/api/release/items/${id}`, { method: "PATCH", body: { changes, expectedRev: current?.rev } }) as never,
        (s) => editItem(s, id, changes),
      );
    },
    [run],
  );

  const deleteItem = useCallback(
    (id: string) =>
      run(
        () => apiJson<Snapshot>(`/api/release/items/${id}`, { method: "DELETE" }) as never,
        (s) => removeItem(s, id),
      ),
    [run],
  );

  const decide = useCallback(
    (batchId: string, decision: "approved" | "rejected") => {
      const batch = snapRef.current.batches.find((b) => b.id === batchId);
      return run(
        () => apiJson<Snapshot>(`/api/release/batches/${batchId}`, { method: "PATCH", body: { decision, expectedRev: batch?.rev } }) as never,
        (s) => {
          const b = s.batches.find((x) => x.id === batchId);
          if (!b || b.status !== "waiting") throw new DataError(409, "version-conflict", "This batch was already decided. A decision is final.");
          if (decision === "approved") {
            const ready = batchReadiness(s, b.batchNo);
            if (!ready.ok) throw new DataError(409, "batch-not-ready", `This batch can't be approved yet. ${ready.problems.join(" ")}`);
          }
          // On a device this is only a note. It authorizes nothing.
          return { ...s, batches: s.batches.map((x) => (x.id === batchId ? { ...x, status: decision, decidedBy: "this device", decidedAt: new Date().toISOString(), rev: decision } : x)) };
        },
        decision === "approved" ? "Approved." : "Rejected.",
      );
    },
    [run],
  );

  const copyDevice = useCallback(async () => {
    setBusy(true);
    setError("");
    const res = await apiJson<Snapshot & { created: number; updated: number }>("/api/release/copy", { method: "POST", body: { items: readDevice().items } });
    if (res.ok) {
      put(res.data);
      setPlace("database");
      setNote(`Copied ${res.data.created} to the database${res.data.updated ? `, ${res.data.updated} skipped (already there)` : ""}. Dates and decisions are not copied: build the schedule here. The copies on this device were left in place.`);
    } else setError(`Copy failed: ${res.message}`);
    setBusy(false);
  }, []);

  return { mode, loading: mode === "checking", place, note, items: snap.items, batches: snap.batches, status, busy, error, deviceCount, importText, importManifest, op, updateItem, deleteItem, decide, copyDevice };
}
