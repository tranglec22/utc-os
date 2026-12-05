import type { Track } from "./types.ts";

/**
 * Lock screen / notification controls (Media Session API).
 * Written against small structural types so it can be tested without a browser.
 */
export type SessionAction = "play" | "pause" | "previoustrack" | "nexttrack" | "seekto" | "seekbackward" | "seekforward" | "stop";

export type SessionDetails = { action: SessionAction; seekTime?: number; seekOffset?: number; fastSeek?: boolean };

export type MediaSessionLike = {
  metadata: unknown;
  playbackState: "none" | "paused" | "playing";
  setActionHandler(action: SessionAction, handler: ((details: SessionDetails) => void) | null): void;
  setPositionState?(state?: { duration: number; position: number; playbackRate: number }): void;
};

export type SessionEnv = {
  mediaSession?: MediaSessionLike;
  MediaMetadata?: new (init: { title: string; artist: string; album: string; artwork: { src: string; sizes?: string; type?: string }[] }) => unknown;
};

export type SessionHandlers = {
  play: () => void;
  pause: () => void;
  previous: () => void;
  next: () => void;
  seekTo: (seconds: number) => void;
  seekBy: (deltaSeconds: number) => void;
};

export const SEEK_STEP_SECONDS = 10;

const ALL_ACTIONS: SessionAction[] = ["play", "pause", "previoustrack", "nexttrack", "seekto", "seekbackward", "seekforward", "stop"];

/** Returns false when the browser has no media session (the player still works, just without lock screen buttons). */
export function installSession(env: SessionEnv, h: SessionHandlers): boolean {
  const ms = env.mediaSession;
  if (!ms) return false;
  const set = (action: SessionAction, fn: ((d: SessionDetails) => void) | null) => {
    try {
      ms.setActionHandler(action, fn);
    } catch {
      /* this browser does not support that action */
    }
  };
  set("play", () => h.play());
  set("pause", () => h.pause());
  set("stop", () => h.pause());
  set("previoustrack", () => h.previous());
  set("nexttrack", () => h.next());
  set("seekto", (d) => {
    if (typeof d.seekTime === "number") h.seekTo(d.seekTime);
  });
  set("seekbackward", (d) => h.seekBy(-(d.seekOffset ?? SEEK_STEP_SECONDS)));
  set("seekforward", (d) => h.seekBy(d.seekOffset ?? SEEK_STEP_SECONDS));
  return true;
}

export function removeSession(env: SessionEnv): void {
  const ms = env.mediaSession;
  if (!ms) return;
  for (const a of ALL_ACTIONS) {
    try {
      ms.setActionHandler(a, null);
    } catch {
      /* ignore */
    }
  }
  ms.metadata = null;
  ms.playbackState = "none";
}

/** Shows the current song on the lock screen. `absolute` turns a path into a full address. */
export function setSessionTrack(env: SessionEnv, track: Track | null, absolute: (src: string) => string): void {
  const ms = env.mediaSession;
  if (!ms) return;
  if (!track || !env.MediaMetadata) {
    ms.metadata = null;
    return;
  }
  ms.metadata = new env.MediaMetadata({
    title: track.title,
    artist: track.artist ?? "Lil Wiz-Nap",
    album: track.album ?? "UTC.OS Cosmic Jukebox",
    artwork: track.coverSrc ? [{ src: absolute(track.coverSrc) }] : [],
  });
}

export function setSessionPlayback(env: SessionEnv, playing: boolean, hasTrack: boolean): void {
  const ms = env.mediaSession;
  if (!ms) return;
  ms.playbackState = !hasTrack ? "none" : playing ? "playing" : "paused";
}

export function setSessionPosition(env: SessionEnv, position: number, duration: number, rate: number): void {
  const ms = env.mediaSession;
  if (!ms || typeof ms.setPositionState !== "function") return;
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(position)) return;
  try {
    ms.setPositionState({ duration, position: Math.min(Math.max(0, position), duration), playbackRate: rate > 0 ? rate : 1 });
  } catch {
    /* some browsers throw for odd values */
  }
}
