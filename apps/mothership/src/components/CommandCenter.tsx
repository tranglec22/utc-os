"use client";

import { CORE_AGENTS, SPECIALISTS } from "@/lib/agents";
import { RoomLink } from "./RoomLink";

export function CommandCenter() {
  return (
    <section className="bridge" aria-label="Command Center">
      <div className="bridge-bg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/reference/bridge-anchor.jpg"
          alt="Year-3000 mothership bridge: Pittsburgh dusk through a curved viewport, gold AXION console, and purple agent holograms."
        />
      </div>
      <RoomLink href="/rooms/music" className="data-wall-hit" aria-label="Music data wall. Music deck is not built yet.">
        <span className="visually-hidden">Music data wall</span>
      </RoomLink>
      <div className="bridge-hud">
        <div className="hologram-row" aria-label="Core agents">
          {CORE_AGENTS.map((agent) => (
            <RoomLink key={agent.id} href={`/rooms/bot-city?agent=${agent.id}`} className="hologram">
              <span className="body">
                <span className="initials">{agent.initials}</span>
              </span>
              <span className="name">{agent.name}</span>
              <span className="role">{agent.role}</span>
            </RoomLink>
          ))}
        </div>
        <div className="specialist-row" aria-label="Specialists">
          {SPECIALISTS.map((agent) => (
            <RoomLink key={agent.id} href={`/rooms/bot-city?agent=${agent.id}`} className="specialist-chip">
              {agent.initials} {agent.name}
            </RoomLink>
          ))}
        </div>
        <div className="axion-console">
          <div className="sphere-wrap">
            <div className="rings" aria-hidden="true" />
            <div className="sphere" style={{ viewTransitionName: "axion-sphere" }} aria-hidden="true" />
          </div>
          <div className="console-label">AXION</div>
          <p className="console-hint">Master intelligence is not connected yet. No replies will be invented.</p>
          <input
            className="axion-input"
            disabled
            placeholder="AXION is not connected"
            aria-label="AXION command input, not connected"
          />
        </div>
      </div>
    </section>
  );
}
