"use client";

import { useId } from "react";

export function MiniPlayer() {
  const instanceId = useId();

  return (
    <aside
      className="mini-player"
      data-player-instance={instanceId}
      aria-label="Mini music player"
    >
      <div className="vu" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div className="meta">
        <strong>Cosmic Jukebox</strong>
        <p>No track loaded. The music deck is not built yet.</p>
      </div>
    </aside>
  );
}
