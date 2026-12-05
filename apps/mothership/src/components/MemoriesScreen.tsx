"use client";

import { useCallback, useEffect, useState } from "react";
import { getItem, setItem } from "@/lib/store";
import { apiJson, fetchStorageStatus, type Place } from "@/lib/storage-client";
import { StorageBadge } from "./StorageBadge";

type Memory = { id: string; title: string; detail: string; at: string };
/** Shape the UTC.OS shell saves on the device, kept so a shell backup stays compatible. */
type DeviceMemory = { id: string; title: string; detail?: string; bucket?: string; workspace?: string; local?: boolean; at?: string };
type DbMemory = { id: string; title: string; detail: string; createdAt: string };

function fromDevice(items: DeviceMemory[]): Memory[] {
  return items
    .filter((m) => m && typeof m.title === "string")
    .map((m) => ({ id: m.id, title: m.title, detail: m.detail ?? "", at: m.at ?? "" }))
    .reverse();
}

export function MemoriesScreen() {
  const [mode, setMode] = useState<"checking" | "database" | "device">("checking");
  const [place, setPlace] = useState<Place>("checking");
  const [note, setNote] = useState("");
  const [items, setItems] = useState<Memory[]>([]);
  const [deviceCount, setDeviceCount] = useState(0);
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const loadDb = useCallback(async () => {
    const res = await apiJson<{ memories: DbMemory[] }>("/api/memories");
    if (!res.ok) {
      setMode("device");
      setPlace("device-fallback");
      setNote(`The database did not answer (${res.message}). Showing this device only.`);
      setItems(fromDevice(getItem<DeviceMemory[]>("memories", [])));
      return;
    }
    setItems(res.data.memories.map((m) => ({ id: m.id, title: m.title, detail: m.detail, at: m.createdAt })));
    setPlace("database");
  }, []);

  useEffect(() => {
    let live = true;
    void (async () => {
      const status = await fetchStorageStatus();
      if (!live) return;
      const device = getItem<DeviceMemory[]>("memories", []);
      setDeviceCount(Array.isArray(device) ? device.length : 0);
      if (status.state === "database") {
        setMode("database");
        setNote(status.detail);
        await loadDb();
        return;
      }
      setMode("device");
      setPlace("device");
      setNote(status.state === "device" ? status.reason : "");
      setItems(fromDevice(Array.isArray(device) ? device : []));
    })();
    return () => {
      live = false;
    };
  }, [loadDb]);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    const t = title.trim();
    if (!t) return;
    setBusy(true);
    setError("");
    if (mode === "database") {
      const res = await apiJson<{ memory: DbMemory }>("/api/memories", { method: "POST", body: { title: t, detail: detail.trim() } });
      if (res.ok) {
        setItems((prev) => [{ id: res.data.memory.id, title: res.data.memory.title, detail: res.data.memory.detail, at: res.data.memory.createdAt }, ...prev]);
        setTitle("");
        setDetail("");
        setPlace("database");
        setNote("Saved just now.");
      } else {
        setError(`Not saved to the database: ${res.message}`);
      }
      setBusy(false);
      return;
    }
    const device = getItem<DeviceMemory[]>("memories", []);
    const entry: DeviceMemory = {
      id: `lm${Date.now()}`,
      title: t,
      detail: detail.trim(),
      bucket: "inbox",
      workspace: "All work",
      local: true,
      at: new Date().toISOString(),
    };
    const next = [...(Array.isArray(device) ? device : []), entry];
    if (setItem("memories", next)) {
      setItems(fromDevice(next));
      setTitle("");
      setDetail("");
    } else {
      setError("This browser would not let the app store it. Not saved.");
    }
    setBusy(false);
  }

  async function remove(id: string) {
    setBusy(true);
    setError("");
    if (mode === "database") {
      const res = await apiJson<{ archived: boolean }>(`/api/memories/${id}`, { method: "DELETE" });
      if (res.ok) setItems((prev) => prev.filter((m) => m.id !== id));
      else setError(`Not archived: ${res.message}`);
    } else {
      const next = getItem<DeviceMemory[]>("memories", []).filter((m) => m.id !== id);
      setItem("memories", next);
      setItems(fromDevice(next));
    }
    setBusy(false);
  }

  async function copyDevice() {
    setBusy(true);
    setError("");
    const device = getItem<DeviceMemory[]>("memories", []);
    const res = await apiJson<{ copied: number; skipped: number }>("/api/memories/copy", { method: "POST", body: { items: device } });
    if (res.ok) {
      setNote(`Copied ${res.data.copied} to the database${res.data.skipped ? `, ${res.data.skipped} were already there` : ""}. The device copy was left in place.`);
      await loadDb();
    } else {
      setError(`Copy failed: ${res.message}`);
    }
    setBusy(false);
  }

  return (
    <article className="room-page" data-lighting="cool-violet">
      <p className="room-kicker">Memory</p>
      <h1>Second Brain</h1>
      <p className="blurb">
        Notes and memories you save yourself. This first version has memories only. The knowledge library and the Brain Map are not built yet, and there is no sample data here.
      </p>
      <StorageBadge place={place} note={note} saving={busy} />
      <div className="glass-panel stack">
        {mode === "database" && deviceCount > 0 ? (
          <div className="storage-banner">
            <p>{deviceCount} memor{deviceCount === 1 ? "y is" : "ies are"} saved on this device. Copy them to the database to keep them there.</p>
            <button className="btn" type="button" disabled={busy} onClick={() => void copyDevice()}>
              Copy this device’s memories to the database
            </button>
          </div>
        ) : null}
        <form className="room-form" onSubmit={(e) => void add(e)}>
          <label>
            <span>Memory</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="What should be remembered?" />
          </label>
          <label>
            <span>Detail (optional)</span>
            <textarea value={detail} onChange={(e) => setDetail(e.target.value)} rows={3} maxLength={20000} />
          </label>
          <button className="btn" type="submit" disabled={busy || mode === "checking"}>
            Save memory
          </button>
        </form>
        {error ? <p className="import-msg err">{error}</p> : null}
        <section>
          <h2>Saved memories</h2>
          {mode === "checking" ? (
            <p className="empty-note">Loading…</p>
          ) : items.length === 0 ? (
            <p className="empty-note">No memories saved yet.</p>
          ) : (
            <ul className="list editable">
              {items.map((m) => (
                <li key={m.id}>
                  <span>
                    <strong>{m.title}</strong>
                    {m.detail ? <span className="memory-detail">{m.detail}</span> : null}
                  </span>
                  <span className="row-actions">
                    <button type="button" className="btn-quiet" disabled={busy} onClick={() => void remove(m.id)}>
                      {mode === "database" ? "Archive" : "Remove"}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </article>
  );
}
