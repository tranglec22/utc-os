import { CORE_AGENTS, SPECIALISTS } from "@/lib/agents";
import { Hologram, HologramDefs } from "./Hologram";
import { RoomLink } from "./RoomLink";

// Deterministic particle field (no randomness during render).
const PARTICLES = Array.from({ length: 18 }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  bottom: (i * 23 + 7) % 60,
  size: 1 + ((i * 7) % 3),
  delay: (i * 0.9) % 9,
  duration: 11 + ((i * 5) % 9),
  gold: i % 3 === 0,
}));

export function CommandCenter() {
  return (
    <section className="bridge" aria-label="Command Center">
      <HologramDefs />
      <div className="bridge-bg" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/reference/bridge-anchor.jpg" alt="" />
        <div className="bridge-scrim" />
      </div>
      <div className="particles" aria-hidden="true">
        {PARTICLES.map((p, i) => (
          <span
            key={i}
            className={p.gold ? "particle gold" : "particle"}
            style={{
              left: `${p.left}%`,
              bottom: `${p.bottom}%`,
              width: p.size,
              height: p.size,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration}s`,
            }}
          />
        ))}
      </div>
      <RoomLink href="/rooms/music" className="data-wall-hit">
        <span className="visually-hidden">Music data wall. The music deck is not built yet.</span>
      </RoomLink>

      <div className="bridge-hud">
        <header className="crew-deck">
          <div className="section-label">
            <span className="hairline" />
            <span>Command crew</span>
            <span className="hairline" />
          </div>
          <div className="holo-ring-row" aria-label="Core agents">
            {CORE_AGENTS.map((agent, i) => (
              <RoomLink
                key={agent.id}
                href={`/rooms/bot-city?agent=${agent.id}`}
                className="holo-link"
              >
                <Hologram agent={agent} index={i} />
              </RoomLink>
            ))}
          </div>
          <div className="specialist-row" aria-label="Specialists">
            {SPECIALISTS.map((agent) => (
              <RoomLink
                key={agent.id}
                href={`/rooms/bot-city?agent=${agent.id}`}
                className="specialist-chip"
              >
                {agent.name}
              </RoomLink>
            ))}
          </div>
        </header>

        <div className="axion-console">
          <div className="sphere-wrap">
            <svg className="orbit orbit-a" viewBox="0 0 200 200" aria-hidden="true">
              <circle cx="100" cy="100" r="96" />
              <circle cx="100" cy="100" r="84" className="dash" />
            </svg>
            <svg className="orbit orbit-b" viewBox="0 0 200 200" aria-hidden="true">
              <circle cx="100" cy="100" r="72" />
              <path d="M100 4 V16 M100 184 V196 M4 100 H16 M184 100 H196" />
            </svg>
            <div className="sphere-glow" aria-hidden="true" />
            <div className="sphere" style={{ viewTransitionName: "axion-sphere" }} aria-hidden="true">
              <span className="sphere-core" />
            </div>
          </div>
          <div className="console-plate">
            <p className="console-kicker">Master intelligence</p>
            <h1 className="console-label">AXION</h1>
            <p className="console-hint">Not connected yet. No replies will be invented.</p>
            <div className="axion-input" role="textbox" aria-disabled="true" aria-label="AXION command input, not connected">
              <span className="axion-input-dot" />
              <span>AXION is offline</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
