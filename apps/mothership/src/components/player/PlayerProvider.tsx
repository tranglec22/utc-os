"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getItem, setItem } from "@/lib/store";
import {
  advance, clearQueue, currentTrack, cycleRepeat, emptyQueue, enqueue, enqueueNext, jumpTo, moveItem, removeAt,
  replaceQueue, restore, retreat, snapshot, toggleShuffle, type QueueState, type Step,
} from "@/lib/music/queue";
import { allSongs, deleteSong, putSong, type SavedSong } from "@/lib/music/device-store";
import { id3TagLength, readId3 } from "@/lib/music/id3";
import { parseTrackLink } from "@/lib/music/links";
import { clampSeek } from "@/lib/music/time";
import {
  installSession, removeSession, setSessionPlayback, setSessionPosition, setSessionTrack, type SessionEnv,
} from "@/lib/music/media-session";
import type { Track } from "@/lib/music/types";

export type LibraryStatus = "loading" | "ready" | "error";
export type SourceInfo = {
  folder: { configured: boolean; readable: boolean; count: number };
  urls: { configured: boolean; count: number };
  warnings: string[];
};

export type PlayerApi = {
  library: Track[];
  libraryStatus: LibraryStatus;
  sources: SourceInfo;
  savedOnDevice: number;
  queue: QueueState;
  current: Track | null;
  playing: boolean;
  buffering: boolean;
  position: number;
  duration: number;
  volume: number;
  error: string | null;
  notice: string | null;
  lockScreen: boolean;
  instanceId: string;
  toggle: () => void;
  play: () => void;
  pause: () => void;
  next: () => void;
  previous: () => void;
  seek: (seconds: number) => void;
  setVolume: (v: number) => void;
  playFrom: (tracks: Track[], index: number) => void;
  playAll: () => void;
  jump: (index: number) => void;
  addToQueue: (track: Track) => void;
  playNext: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  moveInQueue: (from: number, to: number) => void;
  clearUpcoming: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addDeviceFiles: (files: File[]) => Promise<void>;
  addLink: (text: string) => Promise<boolean>;
  removeSaved: (id: string) => Promise<void>;
  refreshLibrary: () => Promise<void>;
  /** The scrubber calls this when a drag starts so playback updates do not yank the thumb. */
  beginScrub: () => void;
};

const PlayerContext = createContext<PlayerApi | null>(null);

export function usePlayer(): PlayerApi {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used inside <PlayerProvider>");
  return ctx;
}

const NO_SOURCES: SourceInfo = { folder: { configured: false, readable: false, count: 0 }, urls: { configured: false, count: 0 }, warnings: [] };
const AUDIO_EXT = /\.(mp3|m4a|aac|wav|flac|ogg|oga|opus|weba)$/i;
const SAVE_KEY = "player";

async function loadServerLibrary(): Promise<(SourceInfo & { tracks: Track[] }) | null> {
  try {
    const res = await fetch("/api/music/library", { credentials: "same-origin", cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<SourceInfo> & { tracks?: Track[] };
    return {
      tracks: Array.isArray(data.tracks) ? data.tracks : [],
      folder: data.folder ?? NO_SOURCES.folder,
      urls: data.urls ?? NO_SOURCES.urls,
      warnings: data.warnings ?? [],
    };
  } catch {
    return null;
  }
}

type Saved = { queue?: unknown; volume?: number };

let counter = 0;
function uid(prefix: string) {
  counter += 1;
  return `${prefix}${Date.now().toString(36)}${counter}${Math.random().toString(36).slice(2, 6)}`;
}

function songToTrack(s: SavedSong, urls: string[]): Track {
  const cover = s.cover ? URL.createObjectURL(s.cover) : undefined;
  if (cover) urls.push(cover);
  if (s.kind === "file" && s.blob) {
    const src = URL.createObjectURL(s.blob);
    urls.push(src);
    return { id: s.id, title: s.title, artist: s.artist, album: s.album, src, coverSrc: cover, origin: "device" };
  }
  return { id: s.id, title: s.title, artist: s.artist, album: s.album, src: s.url ?? "", coverSrc: cover, origin: "link" };
}

async function tagsForFile(file: File) {
  try {
    if (!/\.mp3$/i.test(file.name) && file.type !== "audio/mpeg") return {};
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    const len = id3TagLength(head);
    if (len === 0 || len > 12 * 1024 * 1024) return {};
    return readId3(new Uint8Array(await file.slice(0, len).arrayBuffer()));
  } catch {
    return {};
  }
}

function fileTitle(name: string) {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/^\s*\d{1,3}\s*[-._)]\s*/, "").replace(/_+/g, " ").trim();
  return base || name;
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [instanceId] = useState(() => uid("player-"));
  const [serverTracks, setServerTracks] = useState<Track[]>([]);
  const [sources, setSources] = useState<SourceInfo>(NO_SOURCES);
  const [libraryStatus, setLibraryStatus] = useState<LibraryStatus>("loading");
  const [savedTracks, setSavedTracks] = useState<Track[]>([]);
  const [queue, setQueueState] = useState<QueueState>(emptyQueue);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.9);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lockScreen, setLockScreen] = useState(false);

  const queueRef = useRef(queue);
  const intentRef = useRef(false); // the owner wants sound
  const loadedIdRef = useRef<string | null>(null);
  const objectUrls = useRef<string[]>([]);
  const restoredRef = useRef(false);
  const draggingRef = useRef(false);

  const library = useMemo(() => [...serverTracks, ...savedTracks], [serverTracks, savedTracks]);
  const libraryRef = useRef(library);
  useEffect(() => {
    libraryRef.current = library;
  }, [library]);

  const commit = useCallback((next: QueueState) => {
    queueRef.current = next;
    setQueueState(next);
  }, []);

  /* ---------- library: folder + links from the server, device songs from this browser ---------- */
  const serverRef = useRef<Track[]>([]);
  const savedRef = useRef<Track[]>([]);
  const readyRef = useRef({ server: false, saved: false });

  // Brings back the volume and the queue from last time, once both song sources have answered.
  const tryRestore = useCallback(() => {
    if (restoredRef.current || !readyRef.current.server || !readyRef.current.saved) return;
    restoredRef.current = true;
    const saved = getItem<Saved>(SAVE_KEY, {});
    if (typeof saved.volume === "number" && saved.volume >= 0 && saved.volume <= 1) setVolumeState(saved.volume);
    const restored = restore(saved.queue, [...serverRef.current, ...savedRef.current]);
    if (restored.items.length > 0 || restored.shuffle || restored.repeat !== "off") commit(restored);
    else setQueueState((q) => ({ ...q })); // lets the "save" effect run so the first visit is remembered
  }, [commit]);

  const applyServer = useCallback(
    (result: Awaited<ReturnType<typeof loadServerLibrary>>) => {
      if (result) {
        serverRef.current = result.tracks;
        setServerTracks(result.tracks);
        setSources({ folder: result.folder, urls: result.urls, warnings: result.warnings });
        setLibraryStatus("ready");
      } else {
        serverRef.current = [];
        setServerTracks([]);
        setSources(NO_SOURCES);
        setLibraryStatus("error");
      }
      readyRef.current.server = true;
      tryRestore();
    },
    [tryRestore],
  );

  const refreshLibrary = useCallback(async () => {
    applyServer(await loadServerLibrary());
  }, [applyServer]);

  useEffect(() => {
    let live = true;
    void loadServerLibrary().then((r) => {
      if (live) applyServer(r);
    });
    void allSongs().then((songs) => {
      if (!live) return;
      const tracks = songs.map((s) => songToTrack(s, objectUrls.current));
      savedRef.current = tracks;
      setSavedTracks(tracks);
      readyRef.current.saved = true;
      tryRestore();
    });
    const urls = objectUrls.current;
    return () => {
      live = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [applyServer, tryRestore]);

  useEffect(() => {
    if (!restoredRef.current) return;
    setItem(SAVE_KEY, { queue: snapshot(queue), volume });
  }, [queue, volume]);

  /* ---------- audio element wiring ---------- */
  const current = currentTrack(queue);

  const startPlayback = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    const p = a.play();
    if (p && typeof p.catch === "function") {
      p.catch((err: unknown) => {
        const name = err instanceof Error ? err.name : "";
        if (name === "AbortError") return; // a newer load replaced this one
        intentRef.current = false;
        setPlaying(false);
        if (name === "NotAllowedError") setNotice("Tap play to start the sound.");
      });
    }
  }, []);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    if (!current) {
      if (loadedIdRef.current) {
        a.pause();
        a.removeAttribute("src");
        a.load();
        loadedIdRef.current = null;
      }
      return;
    }
    if (loadedIdRef.current === current.id) return;
    loadedIdRef.current = current.id;
    a.src = current.src;
    a.load();
    if (intentRef.current) startPlayback();
  }, [current, startPlayback]);

  useEffect(() => {
    const a = audioRef.current;
    if (a) a.volume = volume;
  }, [volume]);

  const applyStep = useCallback(
    (step: Step) => {
      const a = audioRef.current;
      if (step.action === "stop") {
        intentRef.current = false;
        a?.pause();
        if (a) a.currentTime = 0;
        commit(step.state);
        return;
      }
      intentRef.current = true;
      commit(step.state);
      if (step.action === "restart" && a) {
        a.currentTime = 0;
        startPlayback();
      }
    },
    [commit, startPlayback],
  );

  const onEnded = useCallback(() => {
    // Song finished by itself: Repeat/shuffle rules decide what happens.
    applyStep(advance(queueRef.current, true));
  }, [applyStep]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const on = <K extends keyof HTMLMediaElementEventMap>(name: K, fn: () => void) => {
      a.addEventListener(name, fn);
      return () => a.removeEventListener(name, fn);
    };
    const offs = [
      on("play", () => setPlaying(true)),
      on("playing", () => {
        setPlaying(true);
        setBuffering(false);
        setError(null);
        setNotice(null);
      }),
      on("pause", () => setPlaying(false)),
      // A new song is loading (or the source was cleared): start its clock from zero.
      on("loadstart", () => {
        setPosition(0);
        setDuration(0);
        setError(null);
      }),
      on("emptied", () => {
        setPosition(0);
        setDuration(0);
        setPlaying(false);
      }),
      on("waiting", () => setBuffering(true)),
      on("canplay", () => setBuffering(false)),
      on("timeupdate", () => {
        if (!draggingRef.current) setPosition(a.currentTime);
      }),
      on("seeked", () => setPosition(a.currentTime)),
      on("durationchange", () => setDuration(Number.isFinite(a.duration) ? a.duration : 0)),
      on("loadedmetadata", () => setDuration(Number.isFinite(a.duration) ? a.duration : 0)),
      on("ended", onEnded),
      on("error", () => {
        if (!a.getAttribute("src")) return;
        intentRef.current = false;
        setPlaying(false);
        setBuffering(false);
        const t = currentTrack(queueRef.current);
        setError(
          t?.origin === "link"
            ? `Could not play “${t.title}”. If it is a Google Drive link, set sharing to “Anyone with the link”, or add the song file from this device instead.`
            : `Could not play “${t?.title ?? "this song"}”. The file may be missing or in a format this browser cannot play.`,
        );
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [onEnded]);

  /* ---------- actions ---------- */
  const pause = useCallback(() => {
    intentRef.current = false;
    audioRef.current?.pause();
  }, []);

  const playFrom = useCallback(
    (tracks: Track[], index: number) => {
      if (tracks.length === 0) return;
      intentRef.current = true;
      setError(null);
      const target = tracks[Math.min(Math.max(0, index), tracks.length - 1)];
      const cur = currentTrack(queueRef.current);
      if (cur && cur.id === target.id && queueRef.current.items.length === tracks.length) {
        const a = audioRef.current;
        if (a) {
          a.currentTime = 0;
          startPlayback();
        }
        return;
      }
      commit(replaceQueue(queueRef.current, tracks, index));
    },
    [commit, startPlayback],
  );

  const play = useCallback(() => {
    const q = queueRef.current;
    if (q.items.length === 0) {
      const lib = libraryRef.current;
      if (lib.length > 0) playFrom(lib, 0);
      return;
    }
    intentRef.current = true;
    setError(null);
    // The loaded source might have failed earlier; reload so a retry really retries.
    const a = audioRef.current;
    if (a && a.error) a.load();
    startPlayback();
  }, [playFrom, startPlayback]);

  const toggle = useCallback(() => {
    const a = audioRef.current;
    if (a && !a.paused) pause();
    else play();
  }, [pause, play]);

  const next = useCallback(() => applyStep(advance(queueRef.current, false)), [applyStep]);
  const previous = useCallback(() => applyStep(retreat(queueRef.current, audioRef.current?.currentTime ?? 0)), [applyStep]);

  const seek = useCallback((seconds: number) => {
    const a = audioRef.current;
    if (!a) return;
    const t = clampSeek(seconds, a.duration);
    a.currentTime = t;
    setPosition(t);
  }, []);

  const setVolume = useCallback((v: number) => setVolumeState(Math.min(1, Math.max(0, v))), []);

  const jump = useCallback(
    (index: number) => {
      const q = queueRef.current;
      if (index < 0 || index >= q.items.length) return;
      if (index === q.index) {
        toggle();
        return;
      }
      intentRef.current = true;
      commit(jumpTo(q, index));
    },
    [commit, toggle],
  );

  const mutateQueue = useCallback(
    (fn: (q: QueueState) => QueueState) => {
      const before = currentTrack(queueRef.current)?.id ?? null;
      const after = fn(queueRef.current);
      commit(after);
      // If the song that was playing got removed, stop sound unless something took its place.
      const now = currentTrack(after)?.id ?? null;
      if (before && now !== before && !after.items.length) intentRef.current = false;
    },
    [commit],
  );

  const addToQueue = useCallback((t: Track) => mutateQueue((q) => enqueue(q, [t])), [mutateQueue]);
  const playNext = useCallback((t: Track) => mutateQueue((q) => enqueueNext(q, t)), [mutateQueue]);
  const removeFromQueue = useCallback((i: number) => mutateQueue((q) => removeAt(q, i)), [mutateQueue]);
  const moveInQueue = useCallback((from: number, to: number) => mutateQueue((q) => moveItem(q, from, to)), [mutateQueue]);
  const clearUpcoming = useCallback(() => {
    intentRef.current = false;
    mutateQueue(clearQueue);
  }, [mutateQueue]);
  const doToggleShuffle = useCallback(() => mutateQueue(toggleShuffle), [mutateQueue]);
  const doCycleRepeat = useCallback(() => mutateQueue(cycleRepeat), [mutateQueue]);
  const playAll = useCallback(() => playFrom(libraryRef.current, 0), [playFrom]);

  const addSaved = useCallback(async (song: SavedSong) => {
    const stored = await putSong(song);
    const track = songToTrack(song, objectUrls.current);
    setSavedTracks((prev) => [...prev, track]);
    return { track, stored };
  }, []);

  const addDeviceFiles = useCallback(
    async (files: File[]) => {
      const songs = files.filter((f) => f.type.startsWith("audio/") || AUDIO_EXT.test(f.name));
      const skipped = files.length - songs.length;
      let added = 0;
      let unsaved = 0;
      let firstNew: Track | null = null;
      for (const file of songs) {
        const tags = await tagsForFile(file);
        const song: SavedSong = {
          id: uid("d"),
          kind: "file",
          title: tags.title || fileTitle(file.name),
          artist: tags.artist,
          album: tags.album,
          blob: file,
          cover: tags.picture ? new Blob([new Uint8Array(tags.picture.data)], { type: tags.picture.mime }) : undefined,
          addedAt: Date.now(),
        };
        const { track, stored } = await addSaved(song);
        if (!stored) unsaved += 1;
        if (!firstNew) firstNew = track;
        added += 1;
      }
      const bits: string[] = [];
      if (added) bits.push(`Added ${added} ${added === 1 ? "song" : "songs"} from this device.`);
      if (skipped) bits.push(`${skipped} ${skipped === 1 ? "file was" : "files were"} skipped because ${skipped === 1 ? "it is" : "they are"} not audio.`);
      if (unsaved) bits.push("This browser would not save them for next time, so they last until you close the app.");
      setNotice(bits.join(" ") || "No audio files were picked.");
      if (firstNew && queueRef.current.items.length === 0) commit(enqueue(queueRef.current, [firstNew]));
    },
    [addSaved, commit],
  );

  const addLink = useCallback(
    async (text: string) => {
      const parsed = parseTrackLink(text);
      if (!parsed.ok) {
        setNotice(parsed.reason);
        return false;
      }
      await addSaved({ id: uid("l"), kind: "link", title: parsed.title, url: parsed.url, addedAt: Date.now() });
      setNotice(parsed.kind === "drive" ? "Added. Google Drive can refuse to stream; if it will not play, add the file from this device instead." : "Added the link.");
      return true;
    },
    [addSaved],
  );

  const removeSaved = useCallback(
    async (id: string) => {
      await deleteSong(id);
      setSavedTracks((prev) => prev.filter((t) => t.id !== id));
      const idx = queueRef.current.items.findIndex((t) => t.id === id);
      if (idx >= 0) mutateQueue((q) => removeAt(q, idx));
    },
    [mutateQueue],
  );

  /* ---------- lock screen controls ---------- */
  const env = useMemo<SessionEnv>(() => {
    if (typeof navigator === "undefined") return {};
    return {
      mediaSession: "mediaSession" in navigator ? (navigator.mediaSession as unknown as SessionEnv["mediaSession"]) : undefined,
      MediaMetadata: typeof window !== "undefined" ? (window as unknown as { MediaMetadata?: SessionEnv["MediaMetadata"] }).MediaMetadata : undefined,
    };
  }, []);

  const handlersRef = useRef({ play, pause, next, previous, seek });
  useEffect(() => {
    handlersRef.current = { play, pause, next, previous, seek };
  }, [play, pause, next, previous, seek]);

  useEffect(() => {
    const ok = installSession(env, {
      play: () => handlersRef.current.play(),
      pause: () => handlersRef.current.pause(),
      next: () => handlersRef.current.next(),
      previous: () => handlersRef.current.previous(),
      seekTo: (s) => handlersRef.current.seek(s),
      seekBy: (d) => handlersRef.current.seek((audioRef.current?.currentTime ?? 0) + d),
    });
    setLockScreen(ok);
    return () => removeSession(env);
  }, [env]);

  useEffect(() => {
    setSessionTrack(env, current, (src) => new URL(src, window.location.href).toString());
  }, [env, current]);
  useEffect(() => {
    setSessionPlayback(env, playing, Boolean(current));
  }, [env, playing, current]);
  useEffect(() => {
    setSessionPosition(env, position, duration, 1);
  }, [env, position, duration]);

  const beginScrub = useCallback(() => {
    draggingRef.current = true;
  }, []);

  // A finished drag hands position updates back to playback.
  useEffect(() => {
    const up = () => {
      draggingRef.current = false;
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  const api: PlayerApi = {
    library, libraryStatus, sources, savedOnDevice: savedTracks.length, queue, current, playing, buffering, position, duration,
    volume, error, notice, lockScreen, instanceId,
    toggle, play, pause, next, previous, seek, setVolume, playFrom, playAll, jump, addToQueue, playNext, removeFromQueue,
    moveInQueue, clearUpcoming, toggleShuffle: doToggleShuffle, cycleRepeat: doCycleRepeat, addDeviceFiles, addLink,
    removeSaved, refreshLibrary, beginScrub,
  };

  return (
    <PlayerContext.Provider value={api}>
      <audio ref={audioRef} preload="metadata" data-testid="player-audio" />
      {children}
    </PlayerContext.Provider>
  );
}
