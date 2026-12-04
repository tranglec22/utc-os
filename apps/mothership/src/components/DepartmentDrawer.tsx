"use client";

import { useMemo } from "react";
import { ROOMS } from "@/lib/rooms";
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

  return (
    <>
      <div
        className={`drawer-backdrop${open ? " open" : ""}`}
        onClick={onClose}
        hidden={!open && undefined}
      />
      <div className={`drawer${open ? " open" : ""}`} role="dialog" aria-label="All departments" aria-hidden={!open}>
        <h2>Departments</h2>
        {decks.map(([deck, rooms]) => (
          <div className="deck-group" key={deck}>
            <h3>{deck}</h3>
            {rooms.map((room) => (
              <RoomLink
                key={room.id}
                href={room.href}
                data-active={room.id === activeId ? "true" : "false"}
                onNavigate={onClose}
              >
                <span>{room.title}</span>
                <small>{room.status === "built" ? "Ready" : "Not built"}</small>
              </RoomLink>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
