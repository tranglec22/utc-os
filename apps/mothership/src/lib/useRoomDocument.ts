"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { STORE_PREFIX } from "./backup";
import { getItem, setItem } from "./store";
import { apiJson, fetchStorageStatus, type Place } from "./storage-client";

type DocResponse = { document: { value: unknown; version: number } | null };

export type RoomDoc<T> = {
  loading: boolean;
  value: T;
  /** Where the data on screen lives right now. */
  place: Place;
  /** Plain-words detail under the label (why the device is used, what failed). */
  note: string;
  /** Database is on, but what you see is only on this device. Not in the database yet. */
  deviceOnly: boolean;
  saving: boolean;
  save: (next: T) => Promise<void>;
  copyToDatabase: () => Promise<void>;
};

/**
 * One JSON document for a room. Reads and writes go through the server's database when it is
 * really connected. Without a database, or when a database write fails, the data is kept
 * on this device and the label says so. It never claims a database save that did not happen.
 */
export function useRoomDocument<T>(key: string, fallback: T): RoomDoc<T> {
  const fallbackRef = useRef(fallback);
  const [state, setState] = useState<{
    loading: boolean;
    value: T;
    place: Place;
    note: string;
    deviceOnly: boolean;
    saving: boolean;
    version: number;
  }>({ loading: true, value: fallback, place: "checking", note: "", deviceOnly: false, saving: false, version: 0 });
  const versionRef = useRef(0);
  const modeRef = useRef<"checking" | "database" | "device">("checking");

  useEffect(() => {
    let live = true;
    void (async () => {
      const status = await fetchStorageStatus();
      if (!live) return;
      const device = getItem<T>(key, fallbackRef.current);
      if (status.state !== "database") {
        modeRef.current = "device";
        setState({
          loading: false,
          value: device,
          place: "device",
          note: status.state === "device" ? status.reason : "",
          deviceOnly: false,
          saving: false,
          version: 0,
        });
        return;
      }
      modeRef.current = "database";
      const res = await apiJson<DocResponse>(`/api/documents/${key}`);
      if (!live) return;
      if (!res.ok) {
        modeRef.current = "device";
        setState({
          loading: false,
          value: device,
          place: "device-fallback",
          note: `The database did not answer (${res.message}). Showing and saving on this device only.`,
          deviceOnly: false,
          saving: false,
          version: 0,
        });
        return;
      }
      if (res.data.document) {
        versionRef.current = res.data.document.version;
        setState({
          loading: false,
          value: res.data.document.value as T,
          place: "database",
          note: status.detail,
          deviceOnly: false,
          saving: false,
          version: res.data.document.version,
        });
        return;
      }
      const hasDevice = typeof window !== "undefined" && window.localStorage.getItem(`${STORE_PREFIX}${key}`) !== null;
      versionRef.current = 0;
      setState({
        loading: false,
        value: device,
        place: hasDevice ? "device" : "database",
        note: hasDevice
          ? "The database is connected, but this is only on this device. It is not in the database yet."
          : status.detail,
        deviceOnly: hasDevice,
        saving: false,
        version: 0,
      });
    })();
    return () => {
      live = false;
    };
  }, [key]);

  const save = useCallback(
    async (next: T) => {
      setState((s) => ({ ...s, value: next, saving: true }));
      if (modeRef.current === "database") {
        const res = await apiJson<DocResponse>(`/api/documents/${key}`, {
          method: "PUT",
          body: { value: next, expectedVersion: versionRef.current },
        });
        if (res.ok && res.data.document) {
          versionRef.current = res.data.document.version;
          setState((s) => ({
            ...s,
            saving: false,
            place: "database",
            deviceOnly: false,
            note: "Saved just now.",
            version: res.data.document!.version,
          }));
          return;
        }
        const ok = setItem(key, next);
        setState((s) => ({
          ...s,
          saving: false,
          place: "device-fallback",
          note: ok
            ? `Not saved to the database (${res.ok ? "no reply" : res.message}). Kept on this device only.`
            : `Not saved to the database (${res.ok ? "no reply" : res.message}) and this device could not store it either.`,
        }));
        return;
      }
      const ok = setItem(key, next);
      setState((s) => ({
        ...s,
        saving: false,
        place: "device",
        note: ok ? s.note : "This browser would not let the app store it. Not saved.",
      }));
    },
    [key],
  );

  const copyToDatabase = useCallback(async () => {
    if (modeRef.current !== "database") return;
    setState((s) => ({ ...s, saving: true }));
    const device = getItem<T>(key, fallbackRef.current);
    const res = await apiJson<DocResponse>(`/api/documents/${key}`, {
      method: "PUT",
      body: { value: device, expectedVersion: versionRef.current, source: "device-copy" },
    });
    if (res.ok && res.data.document) {
      versionRef.current = res.data.document.version;
      setState((s) => ({
        ...s,
        saving: false,
        value: device,
        place: "database",
        deviceOnly: false,
        note: "Copied to the database. The copy on this device was left in place.",
      }));
    } else {
      setState((s) => ({ ...s, saving: false, note: `Copy failed (${res.ok ? "no reply" : res.message}). Still only on this device.` }));
    }
  }, [key]);

  return {
    loading: state.loading,
    value: state.value,
    place: state.place,
    note: state.note,
    deviceOnly: state.deviceOnly,
    saving: state.saving,
    save,
    copyToDatabase,
  };
}
