"use client";

import { fraction, formatTime, spokenTime } from "@/lib/music/time";
import { usePlayer } from "./PlayerProvider";

export function Scrubber() {
  const { position, duration, seek, beginScrub, current } = usePlayer();
  const ready = Boolean(current) && duration > 0;
  const max = ready ? Math.floor(duration * 10) / 10 : 1;
  const value = ready ? Math.min(position, max) : 0;
  return (
    <div className="scrubber">
      <input
        type="range"
        className="scrub-input"
        aria-label="Seek within the song"
        aria-valuetext={ready ? `${spokenTime(value)} of ${spokenTime(duration)}` : "No song loaded"}
        min={0}
        max={max}
        step={0.1}
        value={value}
        disabled={!ready}
        style={{ "--p": `${fraction(value, max) * 100}%` } as React.CSSProperties}
        onPointerDown={beginScrub}
        onChange={(e) => seek(Number(e.target.value))}
      />
      <div className="scrub-times" aria-hidden="true">
        <span data-testid="time-now">{formatTime(value)}</span>
        <span data-testid="time-total">{ready ? formatTime(duration) : "0:00"}</span>
      </div>
    </div>
  );
}
