import "./data-rooms.css";
import { placeLabel, type Place } from "@/lib/storage-client";

/** Honest label for where a room's data lives. Never says "database" unless it is. */
export function StorageBadge({ place, note, saving }: { place: Place; note?: string; saving?: boolean }) {
  const tone = place === "database" ? "db" : place === "checking" ? "wait" : "device";
  return (
    <p className="storage-badge" data-place={place} data-tone={tone} aria-live="polite">
      <span className="storage-badge-label">{saving ? "Saving…" : placeLabel(place)}</span>
      {note ? <span className="storage-badge-note">{note}</span> : null}
    </p>
  );
}
