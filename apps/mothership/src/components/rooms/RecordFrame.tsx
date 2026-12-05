"use client";

import "../data-rooms.css";
import type { Records } from "@/lib/useRecords";
import type { EntityRecord } from "@/lib/data/entities";
import { StorageBadge } from "../StorageBadge";

/** The shared top of every record room: honest label, copy-from-device banner, errors. */
export function RecordFrame<R extends EntityRecord>({
  kicker,
  title,
  lighting,
  blurb,
  rec,
  copyLabel,
  children,
}: {
  kicker: string;
  title: string;
  lighting: string;
  blurb: string;
  rec: Records<R>;
  copyLabel: string;
  children: React.ReactNode;
}) {
  return (
    <article className="room-page" data-lighting={lighting}>
      <p className="room-kicker">{kicker}</p>
      <h1>{title}</h1>
      <p className="blurb">{blurb}</p>
      <StorageBadge place={rec.place} note={rec.note} saving={rec.busy} />
      <div className="glass-panel stack">
        {rec.mode === "database" && rec.deviceCount > 0 ? (
          <div className="storage-banner">
            <p>
              {rec.deviceCount} item{rec.deviceCount === 1 ? " is" : "s are"} saved on this device. Copy {rec.deviceCount === 1 ? "it" : "them"} to the database to keep {rec.deviceCount === 1 ? "it" : "them"} there.
            </p>
            <button className="btn" type="button" disabled={rec.busy} onClick={() => void rec.copyDevice()}>
              {copyLabel}
            </button>
          </div>
        ) : null}
        {rec.error ? (
          <p className="import-msg err" role="alert">
            {rec.error}
          </p>
        ) : null}
        {rec.loading ? <p className="empty-note">Loading…</p> : children}
      </div>
    </article>
  );
}
