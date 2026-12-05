"use client";

import "../data-rooms.css";
import type { Place } from "@/lib/storage-client";
import { StorageBadge } from "../StorageBadge";

/** The shared top of every record room: honest label, copy-from-device banner, errors. */
/** What the frame needs from a room's data hook (records or crew). */
export type FrameState = {
  mode: "checking" | "database" | "device";
  loading: boolean;
  place: Place;
  note: string;
  busy: boolean;
  error: string;
  deviceCount: number;
  copyDevice: () => Promise<void>;
};

export function RecordFrame({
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
  rec: FrameState;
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
