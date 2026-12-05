"use client";

import { useState } from "react";
import type { FileRecord } from "@/lib/data/entities";
import { useRecords } from "@/lib/useRecords";
import { RecordFrame } from "./RecordFrame";

function sizeLabel(n: number | null): string {
  if (n == null) return "size unknown";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function FilesScreen() {
  const rec = useRecords<FileRecord>("files");
  const [linkName, setLinkName] = useState("");
  const [link, setLink] = useState("");

  return (
    <RecordFrame
      kicker="Capture"
      title="File Management"
      lighting="neutral"
      blurb="An index of your files. Only the name, type and size of a file are saved, never the file itself, so a file you pick stays where it is. Google Drive is not connected, and there is no upload or search yet."
      rec={rec}
      copyLabel="Copy this device’s file index to the database"
    >
      <div className="room-form">
        <label>
          <span>Add a file from this device (details only)</span>
          <input
            type="file"
            aria-label="Pick a file to add to the index"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void rec.create({ name: f.name, mimeType: f.type, sizeBytes: f.size, storageProvider: "local-device" });
              e.currentTarget.value = "";
            }}
          />
        </label>
      </div>
      <form
        className="room-form"
        onSubmit={(e) => {
          e.preventDefault();
          void rec.create({ name: linkName, storageProvider: "other", externalRef: link }).then((ok) => {
            if (ok) {
              setLinkName("");
              setLink("");
            }
          });
        }}
      >
        <label>
          <span>Link name</span>
          <input value={linkName} onChange={(e) => setLinkName(e.target.value)} maxLength={255} placeholder="Name" />
        </label>
        <label>
          <span>https:// address</span>
          <input value={link} onChange={(e) => setLink(e.target.value)} maxLength={2000} inputMode="url" placeholder="https://" />
        </label>
        <button className="btn" type="submit" disabled={rec.busy || !linkName.trim() || !link.trim()}>
          Add link
        </button>
      </form>
      <section>
        <h2>Indexed files · {rec.items.length}</h2>
        {rec.items.length === 0 ? (
          <p className="empty-note">No files indexed yet.</p>
        ) : (
          <ul className="list editable">
            {rec.items.map((f) => (
              <li key={f.id}>
                <span>
                  <strong>{f.name}</strong>
                  <span className="memory-detail">
                    {f.storageProvider === "local-device" ? "On a device" : "Link"} · {f.mimeType || "type unknown"} · {sizeLabel(f.sizeBytes)} · {f.sensitivity}
                  </span>
                  {f.externalRef && f.externalRef.startsWith("https://") ? (
                    <a className="memory-detail" href={f.externalRef} target="_blank" rel="noopener noreferrer">
                      {f.externalRef}
                    </a>
                  ) : null}
                </span>
                <span className="row-actions">
                  <button
                    type="button"
                    className="btn-quiet"
                    disabled={rec.busy}
                    onClick={() => void rec.update(f.id, { sensitivity: f.sensitivity === "private" ? "public-safe" : "private" })}
                  >
                    {f.sensitivity === "private" ? "Mark public-safe" : "Make private"}
                  </button>
                  <button
                    type="button"
                    className="btn-quiet"
                    disabled={rec.busy}
                    onClick={() => {
                      if (window.confirm(`Remove “${f.name}” from the index? The file itself is not touched.`)) void rec.remove(f.id);
                    }}
                  >
                    Remove
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </RecordFrame>
  );
}
