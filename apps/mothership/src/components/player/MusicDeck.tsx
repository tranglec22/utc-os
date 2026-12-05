"use client";

import { useId, useRef, useState } from "react";
import type { Room } from "@/lib/rooms";
import type { Track } from "@/lib/music/types";
import { CoverArt } from "./CoverArt";
import { IconClose, IconDown, IconNext, IconNote, IconPause, IconPlay, IconPlus, IconPrev, IconRepeat, IconShuffle, IconUp, IconVolume } from "./icons";
import { usePlayer } from "./PlayerProvider";
import { Scrubber } from "./Scrubber";

type Tab = "queue" | "library" | "add";

const ORIGIN_LABEL: Record<Track["origin"], string> = {
  folder: "Media folder",
  url: "Link list",
  device: "This device",
  link: "Saved link",
};

export function MusicDeck({ room }: { room: Room }) {
  const p = usePlayer();
  const { current, queue, library } = p;
  const hasMusic = library.length > 0 || queue.items.length > 0;
  const [picked, setPicked] = useState<Tab | null>(null);
  const tab: Tab = picked ?? (queue.items.length > 0 ? "queue" : library.length > 0 || p.libraryStatus === "loading" ? "library" : "add");
  const tabsId = useId();

  const status = p.error ? "error" : p.buffering ? "Buffering…" : p.playing ? "Playing" : current ? "Paused" : "Nothing playing";

  return (
    <article className="room-page music-deck" data-lighting={room.lighting} data-testid="music-deck">
      <p className="room-kicker">{room.deck}</p>
      <h1>{room.title}</h1>

      <section className="deck-now glass-panel" aria-label="Now playing">
        <CoverArt src={current?.coverSrc} title={current?.title} className="cover-large" />
        <div className="deck-info">
          <p className="deck-state" role="status" aria-live="polite" data-testid="deck-state">{status === "error" ? "Cannot play" : status}</p>
          <h2 className="deck-title" data-testid="deck-title">{current ? current.title : hasMusic ? "Pick a song" : "No music loaded yet"}</h2>
          <p className="deck-artist">
            {current ? [current.artist ?? "Lil Wiz-Nap", current.album].filter(Boolean).join(" · ") : "Lil Wiz-Nap"}
            {current ? <span className="origin-chip">{ORIGIN_LABEL[current.origin]}</span> : null}
          </p>
          <Scrubber />
          <div className="transport" role="group" aria-label="Playback controls">
            <button type="button" className="pbtn pbtn-sm" aria-label={`Shuffle ${queue.shuffle ? "on" : "off"}`} aria-pressed={queue.shuffle} onClick={p.toggleShuffle}>
              <IconShuffle />
            </button>
            <button type="button" className="pbtn pbtn-lg" aria-label="Previous song" onClick={p.previous} disabled={!current}>
              <IconPrev />
            </button>
            <button
              type="button"
              className="pbtn pbtn-xl"
              aria-label={p.playing ? "Pause" : "Play"}
              aria-pressed={p.playing}
              data-testid="deck-toggle"
              onClick={p.toggle}
              disabled={!hasMusic}
            >
              {p.playing ? <IconPause /> : <IconPlay />}
            </button>
            <button type="button" className="pbtn pbtn-lg" aria-label="Next song" onClick={p.next} disabled={!current}>
              <IconNext />
            </button>
            <button
              type="button"
              className="pbtn pbtn-sm"
              aria-label={`Repeat ${queue.repeat === "one" ? "one song" : queue.repeat === "all" ? "all" : "off"}`}
              aria-pressed={queue.repeat !== "off"}
              data-repeat={queue.repeat}
              onClick={p.cycleRepeat}
            >
              <IconRepeat />
              {queue.repeat === "one" ? <span className="repeat-one" aria-hidden="true">1</span> : null}
            </button>
          </div>
          <label className="volume">
            <IconVolume />
            <span className="sr-only">Volume</span>
            <input type="range" min={0} max={1} step={0.05} value={p.volume} onChange={(e) => p.setVolume(Number(e.target.value))} aria-valuetext={`${Math.round(p.volume * 100)} percent`} />
          </label>
        </div>
      </section>

      {p.error ? <p className="deck-alert" role="alert" data-testid="deck-error">{p.error}</p> : null}
      {p.notice && !p.error ? <p className="deck-notice" role="status">{p.notice}</p> : null}

      <div className="deck-tabs" role="tablist" aria-label="Music lists">
        {(
          [
            ["queue", `Queue (${queue.items.length})`],
            ["library", `Library (${library.length})`],
            ["add", "Add songs"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" id={`${tabsId}-${id}`} aria-selected={tab === id} aria-controls={`${tabsId}-panel`} className="deck-tab" onClick={() => setPicked(id)}>
            {label}
          </button>
        ))}
      </div>

      <div className="deck-panel" role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-${tab}`}>
        {tab === "queue" ? <QueuePanel onBrowse={() => setPicked("library")} onAdd={() => setPicked("add")} /> : null}
        {tab === "library" ? <LibraryPanel onAdd={() => setPicked("add")} /> : null}
        {tab === "add" ? <AddPanel /> : null}
      </div>
    </article>
  );
}

function EmptyState({ onAdd }: { onAdd?: () => void }) {
  return (
    <div className="deck-empty" data-testid="music-empty">
      <IconNote />
      <h3>No music loaded yet</h3>
      <p>
        Nothing is built into the app, so there are no sample songs here. Add your own songs from this phone, or point the app at
        your media folder.
      </p>
      {onAdd ? (
        <button type="button" className="btn" onClick={onAdd}>
          Add songs
        </button>
      ) : null}
    </div>
  );
}

function TrackThumb({ track }: { track: Track }) {
  return <CoverArt src={track.coverSrc} title={track.title} className="cover-row" />;
}

function QueuePanel({ onBrowse, onAdd }: { onBrowse: () => void; onAdd: () => void }) {
  const p = usePlayer();
  const { queue } = p;
  if (queue.items.length === 0) {
    return p.library.length === 0 ? (
      <EmptyState onAdd={onAdd} />
    ) : (
      <div className="deck-empty" data-testid="queue-empty">
        <h3>The queue is empty</h3>
        <p>Pick songs from the library, or play everything.</p>
        <div className="row-actions">
          <button type="button" className="btn" onClick={p.playAll}>
            Play all
          </button>
          <button type="button" className="btn btn-ghost" onClick={onBrowse}>
            Browse library
          </button>
        </div>
      </div>
    );
  }
  return (
    <>
      <ol className="track-list" aria-label="Play queue" data-testid="queue-list">
        {queue.items.map((t, i) => {
          const isCurrent = i === queue.index;
          return (
            <li key={t.id} className="track-row" data-current={isCurrent ? "true" : "false"}>
              <button type="button" className="track-main" onClick={() => p.jump(i)} aria-label={`${isCurrent && p.playing ? "Pause" : "Play"} ${t.title}`}>
                <TrackThumb track={t} />
                <span className="track-text">
                  <span className="track-title">{t.title}</span>
                  <span className="track-sub">{isCurrent ? (p.playing ? "Playing now" : "Up now") : t.artist ?? ORIGIN_LABEL[t.origin]}</span>
                </span>
              </button>
              <button type="button" className="pbtn pbtn-row" aria-label={`Move ${t.title} up`} disabled={i === 0} onClick={() => p.moveInQueue(i, i - 1)}>
                <IconUp />
              </button>
              <button type="button" className="pbtn pbtn-row" aria-label={`Move ${t.title} down`} disabled={i === queue.items.length - 1} onClick={() => p.moveInQueue(i, i + 1)}>
                <IconDown />
              </button>
              <button type="button" className="pbtn pbtn-row" aria-label={`Remove ${t.title} from the queue`} onClick={() => p.removeFromQueue(i)}>
                <IconClose />
              </button>
            </li>
          );
        })}
      </ol>
      <p className="row-actions">
        <button type="button" className="btn btn-ghost" onClick={p.clearUpcoming}>
          Clear queue
        </button>
      </p>
    </>
  );
}

function LibraryPanel({ onAdd }: { onAdd: () => void }) {
  const p = usePlayer();
  if (p.libraryStatus === "loading") return <p className="empty-note">Looking for your songs…</p>;
  if (p.library.length === 0) return <EmptyState onAdd={onAdd} />;
  const inQueue = new Set(p.queue.items.map((t) => t.id));
  return (
    <>
      <p className="row-actions">
        <button type="button" className="btn" onClick={p.playAll} data-testid="play-all">
          Play all
        </button>
      </p>
      <ul className="track-list" aria-label="Library" data-testid="library-list">
        {p.library.map((t, i) => (
          <li key={t.id} className="track-row" data-current={p.current?.id === t.id ? "true" : "false"}>
            <button type="button" className="track-main" onClick={() => p.playFrom(p.library, i)} aria-label={`Play ${t.title}`}>
              <TrackThumb track={t} />
              <span className="track-text">
                <span className="track-title">{t.title}</span>
                <span className="track-sub">{[t.artist, ORIGIN_LABEL[t.origin]].filter(Boolean).join(" · ")}</span>
              </span>
            </button>
            <button type="button" className="pbtn pbtn-row" aria-label={inQueue.has(t.id) ? `${t.title} is already in the queue` : `Add ${t.title} to the queue`} disabled={inQueue.has(t.id)} onClick={() => p.addToQueue(t)}>
              <IconPlus />
            </button>
            {t.origin === "device" || t.origin === "link" ? (
              <button type="button" className="pbtn pbtn-row" aria-label={`Remove ${t.title} from this device`} onClick={() => void p.removeSaved(t.id)}>
                <IconClose />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}

function AddPanel() {
  const p = usePlayer();
  const fileRef = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState("");
  const { sources } = p;

  return (
    <div className="add-panel">
      {p.library.length === 0 && p.libraryStatus !== "loading" ? <EmptyState /> : null}
      <div className="add-card">
        <h3>From this phone</h3>
        <p>Pick songs from your files. On Android the picker also lists Google Drive. Songs stay on this device and are never uploaded.</p>
        <input
          ref={fileRef}
          type="file"
          accept="audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="file-input"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (files.length) void p.addDeviceFiles(files);
          }}
        />
        <button type="button" className="btn" onClick={() => fileRef.current?.click()} data-testid="pick-files">
          Choose songs
        </button>
      </div>

      <form
        className="add-card"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await p.addLink(link)) setLink("");
        }}
      >
        <h3>From a link</h3>
        <p>A link to one song file (https, ending in .mp3 / .m4a / .wav …). Google Drive file links are tried too, but Google can refuse to stream them.</p>
        <label className="field">
          <span>Song link</span>
          <input type="url" inputMode="url" autoComplete="off" placeholder="https://…" value={link} onChange={(e) => setLink(e.target.value)} />
        </label>
        <button type="submit" className="btn" disabled={!link.trim()}>
          Add link
        </button>
      </form>

      <div className="add-card" data-testid="sources">
        <h3>Where your songs come from</h3>
        <ul className="source-list">
          <li>
            <strong>Media folder</strong>
            <span data-testid="source-folder">
              {!sources.folder.configured ? "Not set up" : sources.folder.readable ? `${sources.folder.count} ${sources.folder.count === 1 ? "song" : "songs"}` : "Set, but cannot be opened"}
            </span>
          </li>
          <li>
            <strong>Link list</strong>
            <span>{sources.urls.configured ? `${sources.urls.count} ${sources.urls.count === 1 ? "link" : "links"}` : "Not set up"}</span>
          </li>
          <li>
            <strong>This device</strong>
            <span>{p.savedOnDevice} {p.savedOnDevice === 1 ? "song" : "songs"}</span>
          </li>
        </ul>
        {p.libraryStatus === "error" ? <p className="deck-alert" role="alert">Could not check the media folder. Songs from this device still work.</p> : null}
        {sources.warnings.map((w) => (
          <p key={w} className="deck-notice">{w}</p>
        ))}
        {!sources.folder.configured && !sources.urls.configured ? (
          <p className="fine">To use a media folder or link list, set <code>MOTHERSHIP_MEDIA_DIR</code> or <code>MOTHERSHIP_MEDIA_URLS</code> where the app runs. Steps are in docs/mothership-v2/MUSIC-PLAYER.md.</p>
        ) : null}
        <button type="button" className="btn btn-ghost" onClick={() => void p.refreshLibrary()}>
          Check again
        </button>
      </div>
    </div>
  );
}
