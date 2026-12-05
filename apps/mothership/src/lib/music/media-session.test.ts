import { test } from "node:test";
import assert from "node:assert/strict";
import {
  installSession, removeSession, setSessionPlayback, setSessionPosition, setSessionTrack,
  type MediaSessionLike, type SessionAction, type SessionDetails, type SessionEnv,
} from "./media-session.ts";
import type { Track } from "./types.ts";

function fakeEnv(opts: { throwOn?: SessionAction[]; noPosition?: boolean } = {}) {
  const handlers = new Map<SessionAction, ((d: SessionDetails) => void) | null>();
  const positions: unknown[] = [];
  const ms: MediaSessionLike = {
    metadata: null,
    playbackState: "none",
    setActionHandler(a, h) {
      if (opts.throwOn?.includes(a)) throw new Error("unsupported");
      handlers.set(a, h);
    },
    ...(opts.noPosition ? {} : { setPositionState: (s?: unknown) => void positions.push(s) }),
  };
  class MM {
    init: unknown;
    constructor(init: unknown) {
      this.init = init;
    }
  }
  const env: SessionEnv = { mediaSession: ms, MediaMetadata: MM as unknown as SessionEnv["MediaMetadata"] };
  return { env, ms, handlers, positions };
}

const calls: string[] = [];
const h = {
  play: () => calls.push("play"),
  pause: () => calls.push("pause"),
  previous: () => calls.push("prev"),
  next: () => calls.push("next"),
  seekTo: (s: number) => calls.push(`seekTo:${s}`),
  seekBy: (d: number) => calls.push(`seekBy:${d}`),
};

test("lock screen buttons call the player", () => {
  calls.length = 0;
  const { env, handlers } = fakeEnv();
  assert.equal(installSession(env, h), true);
  handlers.get("play")!({ action: "play" });
  handlers.get("pause")!({ action: "pause" });
  handlers.get("previoustrack")!({ action: "previoustrack" });
  handlers.get("nexttrack")!({ action: "nexttrack" });
  handlers.get("seekto")!({ action: "seekto", seekTime: 42 });
  handlers.get("seekbackward")!({ action: "seekbackward" });
  handlers.get("seekforward")!({ action: "seekforward", seekOffset: 30 });
  assert.deepEqual(calls, ["play", "pause", "prev", "next", "seekTo:42", "seekBy:-10", "seekBy:30"]);
});

test("a browser without media session is handled, and unsupported actions do not break the rest", () => {
  assert.equal(installSession({}, h), false);
  const { env, handlers } = fakeEnv({ throwOn: ["seekto"] });
  assert.equal(installSession(env, h), true);
  assert.ok(handlers.get("play"));
  assert.equal(handlers.has("seekto"), false);
  setSessionTrack({}, null, (s) => s); // no-ops, no throw
});

test("lock screen shows the title, artist, album and absolute cover address", () => {
  const { env, ms } = fakeEnv();
  const track: Track = { id: "a", title: "Song", artist: "Lil Wiz-Nap", album: "Dojo", src: "/s", coverSrc: "/api/music/cover/a", origin: "folder" };
  setSessionTrack(env, track, (s) => `https://host.test${s}`);
  const meta = ms.metadata as { init: { title: string; artist: string; album: string; artwork: { src: string }[] } };
  assert.equal(meta.init.title, "Song");
  assert.equal(meta.init.artist, "Lil Wiz-Nap");
  assert.equal(meta.init.album, "Dojo");
  assert.equal(meta.init.artwork[0].src, "https://host.test/api/music/cover/a");
  setSessionTrack(env, null, (s) => s);
  assert.equal(ms.metadata, null);
});

test("playback state follows play, pause, and no song", () => {
  const { env, ms } = fakeEnv();
  setSessionPlayback(env, true, true);
  assert.equal(ms.playbackState, "playing");
  setSessionPlayback(env, false, true);
  assert.equal(ms.playbackState, "paused");
  setSessionPlayback(env, false, false);
  assert.equal(ms.playbackState, "none");
});

test("position is only reported with a known length and stays in range", () => {
  const { env, positions } = fakeEnv();
  setSessionPosition(env, 5, NaN, 1);
  setSessionPosition(env, 5, 0, 1);
  assert.equal(positions.length, 0);
  setSessionPosition(env, 500, 100, 1);
  assert.deepEqual(positions[0], { duration: 100, position: 100, playbackRate: 1 });
  setSessionPosition(fakeEnv({ noPosition: true }).env, 1, 10, 1); // no throw
});

test("removeSession clears handlers and metadata", () => {
  const { env, ms, handlers } = fakeEnv();
  installSession(env, h);
  removeSession(env);
  assert.equal(handlers.get("play"), null);
  assert.equal(ms.metadata, null);
  assert.equal(ms.playbackState, "none");
});
