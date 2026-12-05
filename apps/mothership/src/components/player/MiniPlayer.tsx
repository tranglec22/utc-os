"use client";

import { fraction } from "@/lib/music/time";
import { RoomLink } from "../RoomLink";
import { CoverArt } from "./CoverArt";
import { IconNext, IconPause, IconPlay, IconPrev } from "./icons";
import { usePlayer } from "./PlayerProvider";

/**
 * Persistent mini player. It lives in the owner layout, above every room, so moving between rooms
 * never remounts it and the song keeps playing (section 49).
 */
export function MiniPlayer() {
  const p = usePlayer();
  const { current, playing, instanceId } = p;
  const hasMusic = Boolean(current) || p.library.length > 0;
  const state = !current ? "empty" : playing ? "playing" : "paused";
  const title = current ? current.title : p.libraryStatus === "loading" ? "Loading music…" : hasMusic ? "Ready to play" : "No music loaded";
  const sub = current
    ? current.artist ?? "Lil Wiz-Nap"
    : hasMusic
      ? `${p.library.length} ${p.library.length === 1 ? "song" : "songs"} ready`
      : "Open the music deck to add songs";

  return (
    <aside
      className="mini-player"
      data-player-instance={instanceId}
      data-state={state}
      data-current-id={current?.id ?? ""}
      aria-label="Mini music player"
      style={{ "--p": `${fraction(p.position, p.duration) * 100}%` } as React.CSSProperties}
    >
      <span className="mini-progress" aria-hidden="true" />
      <RoomLink href="/rooms/music" className="mini-open">
        <CoverArt src={current?.coverSrc} title={current?.title} className="cover-mini" />
        <span className="meta">
          <strong data-testid="mini-title">{title}</strong>
          <span className="sub">{sub}</span>
        </span>
      </RoomLink>
      <div className="mini-controls">
        <button type="button" className="pbtn" aria-label="Previous song" onClick={p.previous} disabled={!current}>
          <IconPrev />
        </button>
        <button
          type="button"
          className="pbtn pbtn-main"
          aria-label={playing ? "Pause" : current || hasMusic ? "Play" : "Play (no music loaded)"}
          aria-pressed={playing}
          onClick={p.toggle}
          disabled={!hasMusic}
        >
          {playing ? <IconPause /> : <IconPlay />}
        </button>
        <button type="button" className="pbtn" aria-label="Next song" onClick={p.next} disabled={!current}>
          <IconNext />
        </button>
      </div>
    </aside>
  );
}
