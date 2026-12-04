import type { Room } from "@/lib/rooms";
import { RoomLink } from "./RoomLink";

export function RoomPlaceholder({ room }: { room: Room }) {
  return (
    <article className="room-page" data-lighting={room.lighting}>
      <p className="room-kicker">{room.deck}</p>
      <h1>{room.title}</h1>
      <span className="not-built">Not built yet</span>
      <p className="blurb">{room.blurb} This room is a placeholder. There is no live data here.</p>
      <div className="glass-panel">
        <p className="empty-note">
          Return to the Command Center, or open Settings to import a local UTC.OS backup. Nothing in this room is connected to a service.
        </p>
        <p style={{ marginTop: 16 }}>
          <RoomLink href="/" className="btn">
            Back to the bridge
          </RoomLink>
        </p>
      </div>
    </article>
  );
}
