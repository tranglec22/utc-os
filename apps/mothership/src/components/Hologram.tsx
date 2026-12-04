import type { Agent } from "@/lib/agents";

/**
 * Generic hologram silhouette.
 * PLACEHOLDER ART: this is a generic bust, not a portrait of the agent.
 * Replace with identity-locked agent portraits once Cody provides them.
 * Shared gradients / patterns live in <HologramDefs />.
 */
export function Hologram({ agent, index = 0 }: { agent: Agent; index?: number }) {
  return (
    <span
      className="holo"
      data-placeholder-art="generic-silhouette"
      style={{ ["--holo-delay" as string]: `${(index % 6) * 0.7}s` }}
    >
      <span className="holo-figure">
        <svg viewBox="0 0 100 132" aria-hidden="true" focusable="false">
          <ellipse className="holo-floor-glow" cx="50" cy="122" rx="40" ry="9" fill="url(#holo-floor)" />
          <path className="holo-cone" d="M20 122 L38 16 L62 16 L80 122 Z" fill="url(#holo-cone)" />
          <g clipPath="url(#holo-clip)">
            <rect x="0" y="0" width="100" height="132" fill="url(#holo-body)" />
            <rect x="0" y="0" width="100" height="132" fill="url(#holo-scan)" opacity="0.55" />
            <rect className="holo-shimmer" x="0" y="-40" width="100" height="36" fill="url(#holo-sheen)" />
          </g>
          <use href="#holo-outline" className="holo-outline" />
          <g className="holo-circuit">
            <path d="M50 56 V66 L36 76 V100 M50 66 L64 76 V106 M36 86 H24 L18 92 M64 90 H76 L82 96 M50 66 V112 M30 70 L22 78" />
            <path d="M43 26 L50 21 L57 26 M44 39 L50 43 L56 39 M50 43 V50" />
            <circle cx="36" cy="100" r="1.4" />
            <circle cx="64" cy="106" r="1.4" />
            <circle cx="18" cy="92" r="1.2" />
            <circle cx="82" cy="96" r="1.2" />
            <circle cx="50" cy="21" r="1.2" />
            <circle cx="50" cy="112" r="1.4" />
          </g>
          <ellipse className="holo-ring" cx="50" cy="122" rx="30" ry="5" />
          <ellipse className="holo-ring inner" cx="50" cy="122" rx="20" ry="3.2" />
        </svg>
      </span>
      <span className="holo-badge">{agent.initials}</span>
      <span className="holo-name">{agent.name}</span>
      <span className="holo-role">{agent.role}</span>
    </span>
  );
}

export function HologramDefs() {
  return (
    <svg className="svg-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <path
          id="holo-outline"
          d="M50 12 C58.5 12 64 18.5 64 28 C64 37 60 44.5 55.5 48 L56 55 C60 57.5 66 59.5 74 62.5 C84 66.5 90 75 92 88 L95 116 L5 116 L8 88 C10 75 16 66.5 26 62.5 C34 59.5 40 57.5 44 55 L44.5 48 C40 44.5 36 37 36 28 C36 18.5 41.5 12 50 12 Z"
        />
        <clipPath id="holo-clip">
          <use href="#holo-outline" />
        </clipPath>
        <linearGradient id="holo-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b98cf2" stopOpacity="0.62" />
          <stop offset="0.45" stopColor="#933aee" stopOpacity="0.34" />
          <stop offset="1" stopColor="#54426f" stopOpacity="0.08" />
        </linearGradient>
        <linearGradient id="holo-sheen" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4e8ff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#f4e8ff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#f4e8ff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="holo-cone" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#933aee" stopOpacity="0.22" />
          <stop offset="1" stopColor="#933aee" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="holo-floor" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#e9c188" stopOpacity="0.5" />
          <stop offset="0.5" stopColor="#933aee" stopOpacity="0.25" />
          <stop offset="1" stopColor="#933aee" stopOpacity="0" />
        </radialGradient>
        <pattern id="holo-scan" width="4" height="3" patternUnits="userSpaceOnUse">
          <rect width="4" height="1" fill="#e7d4ff" fillOpacity="0.45" />
        </pattern>
      </defs>
    </svg>
  );
}
