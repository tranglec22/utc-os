"use client";

import { useId } from "react";

/**
 * Persistent mini-player shell. Lives in the root layout so route changes
 * never remount it (section 49). No audio yet: the music deck is not built.
 */
export function MiniPlayer() {
  const instanceId = useId();

  return (
    <aside className="mini-player" data-player-instance={instanceId} aria-label="Mini music player">
      <span className="mini-disc" aria-hidden="true">
        <span />
      </span>
      <div className="meta">
        <strong>Cosmic Jukebox</strong>
        <p>No track loaded · music deck not built yet</p>
      </div>
      <div className="vu" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
        <span />
      </div>
      <button type="button" className="mini-play" disabled aria-label="Play (no track loaded)">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 5.5v13l10.5-6.5z" />
        </svg>
      </button>
    </aside>
  );
}
