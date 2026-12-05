"use client";

import { useEffect, useState } from "react";
import {
  applyImport,
  buildBackup,
  collectImportEntries,
  mothershipKey,
  parseBackupJson,
} from "@/lib/backup";
import { readRaw, writeRaw } from "@/lib/store";
import { apiJson, fetchStorageStatus } from "@/lib/storage-client";
import { StorageBadge } from "./StorageBadge";

export function SettingsScreen({ children }: { children?: React.ReactNode }) {
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState<"ok" | "err" | "">("");
  const [dbOn, setDbOn] = useState<boolean | null>(null);
  const [dbNote, setDbNote] = useState("");

  useEffect(() => {
    let live = true;
    void fetchStorageStatus().then((status) => {
      if (!live) return;
      setDbOn(status.state === "database");
      setDbNote(status.state === "database" ? status.detail : status.state === "device" ? status.reason : "");
    });
    return () => {
      live = false;
    };
  }, []);

  async function exportBackupFile() {
    let databaseKeys: Record<string, string> = {};
    let fromDb = false;
    if (dbOn) {
      const res = await apiJson<{ keys: Record<string, string> }>("/api/documents/export");
      if (res.ok) {
        databaseKeys = res.data.keys;
        fromDb = true;
      } else {
        setKind("err");
        setMessage(`Export from the database failed (${res.message}). Nothing was downloaded.`);
        return;
      }
    }
    const backup = buildBackup((key) => readRaw(key), databaseKeys);
    const count = Object.keys(backup.keys).length;
    if (!count) {
      setKind("err");
      setMessage("Nothing to export yet. There is no saved data on this device or in the database.");
      return;
    }
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `utcos-mothership-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setKind("ok");
    setMessage(
      `Exported ${count} key(s) from ${fromDb ? "the database and this device" : "this device"}. Credentials are never included.`,
    );
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    const parsed = parseBackupJson(text);
    if (parsed.error) {
      setKind("err");
      setMessage("Import failed — the file is not valid JSON.");
      return;
    }
    const collected = collectImportEntries(parsed.payload);
    if (!collected.ok) {
      setKind("err");
      setMessage(
        collected.reason === "bad-format"
          ? "Import failed — not a UTC.OS shell backup."
          : "Import found no valid utcos-shell: keys. Nothing changed.",
      );
      return;
    }
    const ok = window.confirm(
      `Import ${collected.entries.length} key(s) from “${file.name}” into this app? Your old shell data on this device will be left alone. Credential keys are never imported.`,
    );
    if (!ok) {
      setKind("");
      setMessage("Import cancelled. Nothing changed.");
      return;
    }
    const storage: Record<string, string> = {};
    const result = applyImport(storage, parsed.payload, { confirmed: true });
    for (const [key, value] of Object.entries(storage)) {
      writeRaw(key, value);
    }
    // If world was imported as a JSON string, it is already raw-written.
    void mothershipKey;
    if (dbOn) {
      const saved = await apiJson<{ imported: number }>("/api/documents/import", { method: "POST", body: parsed.payload });
      if (saved.ok) {
        setKind("ok");
        setMessage(
          `Imported ${result.imported} key(s). Saved on this device, and ${saved.data.imported} saved to the database (Today, habits, goals and the other shell data keys). Credentials were excluded.`,
        );
      } else {
        setKind("err");
        setMessage(
          `Imported ${result.imported} key(s) on this device only. The database did not take them (${saved.message}). Credentials were excluded.`,
        );
      }
      return;
    }
    setKind("ok");
    setMessage(`Imported ${result.imported} local key(s). Saved on this device only. Credentials were excluded.`);
  }

  return (
    <article className="room-page" data-lighting="neutral">
      <p className="room-kicker">System</p>
      <h1>Settings & Data</h1>
      <p className="blurb">
        Import a UTC.OS shell backup (format utcos-shell-backup, version 1). Keys are copied into this app’s local store, and into the database when one is connected. The original utcos-shell: keys on this device are not deleted. OpenAI and Agent Core keys are never imported or exported.
      </p>
      {dbOn === null ? (
        <StorageBadge place="checking" />
      ) : (
        <StorageBadge place={dbOn ? "database" : "device"} note={dbNote} />
      )}
      {children}
      <div className="glass-panel stack">
        <h2>Import backup</h2>
        <div className="file-import">
          <input
            type="file"
            accept="application/json,.json"
            aria-label="UTC.OS backup file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              void onFile(file);
              event.currentTarget.value = "";
            }}
          />
        </div>
        <h2>Export backup</h2>
        <p className="blurb-small">Download a utcos-shell-backup file you can keep or import again.</p>
        <button className="btn" type="button" onClick={() => void exportBackupFile()} disabled={dbOn === null}>
          Export backup
        </button>
        {message ? <p className={`import-msg ${kind}`}>{message}</p> : null}
      </div>
    </article>
  );
}
