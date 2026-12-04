"use client";

import { useEffect, useMemo } from "react";
import { LIGHT_HEX, LIGHT_LABEL, ROOMS } from "@/lib/rooms";
import { RoomLink } from "./RoomLink";

export function DepartmentDrawer({
  open,
  onClose,
  activeId,
}: {
  open: boolean;
  onClose: () => void;
  activeId: string;
}) {
  const decks = useMemo(() => {
    const map = new Map<string, typeof ROOMS>();
    for (const room of ROOMS) {
      const list = map.get(room.deck) ?? [];
      list.push(room);
      map.set(room.deck, list);
    }
    return Array.from(map.entries());
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const ready = ROOMS.filter((r) => r.status === "built").length;

  return (
    <div className={`directory${open ? " open" : ""}`} aria-hidden={!open} inert={!open}>
      <div className="directory-backdrop" onClick={onClose} />
      <section className="directory-panel" role="dialog" aria-modal="true" aria-label="Room directory">
        <header className="directory-head">
          <div>
            <p className="directory-kicker">Mothership</p>
            <h2>Room directory</h2>
            <p className="directory-sub">
              {ROOMS.length} rooms · {ready} ready · {ROOMS.length - ready} not built yet
            </p>
          </div>
          <button type="button" className="directory-close" onClick={onClose} aria-label="Close room directory">
            <span />
            <span />
          </button>
        </header>
        <div className="directory-decks">
        {decks.map(([deck, rooms]) => (
          <div className="deck" key={deck}>
            <h3 className="deck-title">
              <span>{deck}</span>
              <span className="hairline" />
            </h3>
            <div className="room-grid">
              {rooms.map((room) => (
                <RoomLink
                  key={room.id}
                  href={room.href}
                  className="room-card"
                  data-active={room.id === activeId ? "true" : "false"}
                  onNavigate={onClose}
                  style={{ ["--room-light" as string]: LIGHT_HEX[room.lighting] }}
                >
                  <span className="room-card-light" aria-hidden="true" />
                  <span className="room-card-title">{room.title}</span>
                  <span className="room-card-blurb">{room.blurb}</span>
                  <span className="room-card-foot">
                    <span className="room-card-temp">
                      <span className="swatch" aria-hidden="true" />
                      {LIGHT_LABEL[room.lighting]}
                    </span>
                    <span className={room.status === "built" ? "room-card-status ready" : "room-card-status"}>
                      {room.status === "built" ? "Ready" : "Not built yet"}
                    </span>
                  </span>
                </RoomLink>
              ))}
            </div>
          </div>
        ))}
        </div>
      </section>
    </div>
  );
}
