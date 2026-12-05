"use client";

import { useState } from "react";
import {
  applyImport,
  collectImportEntries,
  mothershipKey,
  parseBackupJson,
} from "@/lib/backup";
import { writeRaw } from "@/lib/store";

export function SettingsScreen({ children }: { children?: React.ReactNode }) {
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState<"ok" | "err" | "">("");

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
    setKind("ok");
    setMessage(`Imported ${result.imported} local key(s). Saved on this device only. Credentials were excluded.`);
  }

  return (
    <article className="room-page" data-lighting="neutral">
      <p className="room-kicker">System</p>
      <h1>Settings & Data</h1>
      <p className="blurb">
        Import a UTC.OS shell backup (format utcos-shell-backup, version 1). Keys are copied into this app’s local store. The original utcos-shell: keys on this device are not deleted. OpenAI and Agent Core keys are never imported.
      </p>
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
        {message ? <p className={`import-msg ${kind}`}>{message}</p> : null}
      </div>
    </article>
  );
}
