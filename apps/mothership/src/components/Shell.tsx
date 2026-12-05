"use client";

import { useCallback, useState } from "react";
import { usePathname } from "next/navigation";
import { PRIMARY_NAV, roomFromPath } from "@/lib/rooms";
import { MiniPlayer } from "./player/MiniPlayer";
import { OfflineIndicator } from "./OfflineIndicator";
import { WorldCoin } from "./WorldCoin";
import { RoomLink } from "./RoomLink";
import { TransitionOverlay } from "./TransitionOverlay";
import { DepartmentDrawer } from "./DepartmentDrawer";
import { ServiceWorker } from "./ServiceWorker";
import { NavIcon } from "./NavIcon";

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const room = roomFromPath(pathname);
  const [drawer, setDrawer] = useState(false);
  const closeDrawer = useCallback(() => setDrawer(false), []);
  const onBridge = pathname === "/";

  return (
    <div className="vessel" data-lighting={room.lighting} data-room={room.id} data-directory={drawer ? "open" : "closed"}>
      <ServiceWorker />
      <header className="hud-top">
        <RoomLink href="/" className="brand">
          <span className="brand-mark">UTC.OS</span>
          <span className="brand-divider" aria-hidden="true" />
          <span className="brand-sub">{onBridge ? "Mothership" : room.title}</span>
        </RoomLink>
        {!onBridge ? (
          <span className="axion-jewel ambient" style={{ viewTransitionName: "axion-sphere" }} title="AXION" aria-hidden="true" />
        ) : null}
        <div className="hud-spacer" />
        <OfflineIndicator />
        <WorldCoin />
      </header>

      <nav className="side-rail" aria-label="Departments">
        <p className="rail-label">Decks</p>
        {PRIMARY_NAV.map((item) => (
          <RoomLink key={item.id} href={item.href} className="rail-link" data-active={room.id === item.id ? "true" : "false"}>
            <NavIcon id={item.id} />
            <span>{item.title}</span>
          </RoomLink>
        ))}
        <button type="button" className="rail-link rail-all" onClick={() => setDrawer(true)}>
          <NavIcon id="all" />
          <span>All rooms</span>
        </button>
      </nav>

      <main className="room-stage">{children}</main>

      <MiniPlayer />

      <nav className="hud-bottom" aria-label="Primary">
        {PRIMARY_NAV.map((item) => (
          <RoomLink key={item.id} href={item.href} className="nav-item" data-active={room.id === item.id ? "true" : "false"}>
            <NavIcon id={item.id} />
            <span>{item.shortLabel ?? item.title}</span>
          </RoomLink>
        ))}
        <button type="button" className="nav-item" data-active={drawer ? "true" : "false"} onClick={() => setDrawer(true)}>
          <NavIcon id="all" />
          <span>Rooms</span>
        </button>
      </nav>

      <DepartmentDrawer open={drawer} onClose={closeDrawer} activeId={room.id} />
      <TransitionOverlay />
    </div>
  );
}
