"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { PRIMARY_NAV, roomFromPath } from "@/lib/rooms";
import { MiniPlayer } from "./MiniPlayer";
import { OfflineIndicator } from "./OfflineIndicator";
import { WorldCoin } from "./WorldCoin";
import { RoomLink } from "./RoomLink";
import { TransitionOverlay } from "./TransitionOverlay";
import { DepartmentDrawer } from "./DepartmentDrawer";
import { ServiceWorker } from "./ServiceWorker";

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const room = roomFromPath(pathname);
  const [drawer, setDrawer] = useState(false);
  const jewelOnPage = pathname === "/";

  return (
    <div className="vessel" data-lighting={room.lighting} data-room={room.id}>
      <ServiceWorker />
      <header className="hud-top">
        <RoomLink href="/" className="brand">
          <span className="brand-mark">UTC.OS</span>
          <span className="brand-sub">Mothership</span>
        </RoomLink>
        <span
          className={`axion-jewel${jewelOnPage ? "" : " ambient"}`}
          style={jewelOnPage ? undefined : { viewTransitionName: "axion-sphere" }}
          title="AXION"
          aria-hidden="true"
        />
        <div className="hud-spacer" />
        <OfflineIndicator />
        <WorldCoin />
      </header>
      <nav className="side-rail" aria-label="Departments">
        {PRIMARY_NAV.map((item) => (
          <RoomLink
            key={item.id}
            href={item.href}
            data-active={room.id === item.id ? "true" : "false"}
          >
            {item.title}
          </RoomLink>
        ))}
        <button type="button" className="nav-more" onClick={() => setDrawer(true)} style={{ color: "inherit", textAlign: "left", padding: "8px 10px" }}>
          All rooms
        </button>
      </nav>
      <main className="room-stage">{children}</main>
      <MiniPlayer />
      <nav className="hud-bottom" aria-label="Primary">
        {PRIMARY_NAV.map((item) => (
          <RoomLink
            key={item.id}
            href={item.href}
            data-active={room.id === item.id ? "true" : "false"}
          >
            {item.shortLabel ?? item.title}
          </RoomLink>
        ))}
        <button type="button" className="nav-more" onClick={() => setDrawer(true)}>
          All
        </button>
      </nav>
      <DepartmentDrawer open={drawer} onClose={() => setDrawer(false)} activeId={room.id} />
      <TransitionOverlay />
    </div>
  );
}
