import type { Repeat, Track } from "./types.ts";

/**
 * Pure queue logic for the music player. No audio, no browser: just "what plays next".
 * Everything returns a new state; nothing is changed in place.
 */
export type QueueState = {
  items: Track[];
  /** Index of the current song, or -1 when the queue is empty. */
  index: number;
  repeat: Repeat;
  shuffle: boolean;
  /** Shuffle only: ids already played in this pass. */
  played: string[];
  /** Shuffle only: ids in the order they were played, so "previous" goes back to what really played. */
  history: string[];
};

export type Step = { state: QueueState; action: "play" | "restart" | "stop" };
export type Rng = () => number;

/** After this many seconds, "previous" restarts the song instead of going back. */
export const RESTART_AFTER_SECONDS = 3;

export function emptyQueue(): QueueState {
  return { items: [], index: -1, repeat: "off", shuffle: false, played: [], history: [] };
}

export function currentTrack(state: QueueState): Track | null {
  return state.items[state.index] ?? null;
}

function withCurrentPlayed(state: QueueState): QueueState {
  const cur = currentTrack(state);
  if (!cur) return { ...state, played: [], history: [] };
  return { ...state, played: [cur.id], history: [] };
}

/** Replace the whole queue and start at one song. Duplicate ids are dropped. */
export function replaceQueue(state: QueueState, tracks: Track[], startIndex = 0): QueueState {
  const seen = new Set<string>();
  const items: Track[] = [];
  let start = -1;
  tracks.forEach((t, i) => {
    if (seen.has(t.id)) return;
    seen.add(t.id);
    if (i === startIndex) start = items.length;
    items.push(t);
  });
  if (items.length === 0) return { ...state, items: [], index: -1, played: [], history: [] };
  const index = start >= 0 ? start : Math.min(Math.max(0, startIndex), items.length - 1);
  return withCurrentPlayed({ ...state, items, index });
}

/** Add songs to the end. Songs already in the queue are skipped. */
export function enqueue(state: QueueState, tracks: Track[]): QueueState {
  const have = new Set(state.items.map((t) => t.id));
  const added = tracks.filter((t) => {
    if (have.has(t.id)) return false;
    have.add(t.id);
    return true;
  });
  if (added.length === 0) return state;
  const items = [...state.items, ...added];
  if (state.index === -1) return withCurrentPlayed({ ...state, items, index: 0 });
  return { ...state, items };
}

/** Put a song right after the current one ("play next"). */
export function enqueueNext(state: QueueState, track: Track): QueueState {
  if (state.index === -1) return enqueue(state, [track]);
  const cur = currentTrack(state);
  if (cur && cur.id === track.id) return state;
  const rest = state.items.filter((t) => t.id !== track.id);
  const curAt = rest.findIndex((t) => t.id === cur?.id);
  const items = [...rest.slice(0, curAt + 1), track, ...rest.slice(curAt + 1)];
  return { ...state, items, index: curAt };
}

export function removeAt(state: QueueState, at: number): QueueState {
  if (at < 0 || at >= state.items.length) return state;
  const removed = state.items[at];
  const items = state.items.filter((_, i) => i !== at);
  if (items.length === 0) return { ...state, items: [], index: -1, played: [], history: [] };
  let index = state.index;
  if (at < state.index) index -= 1;
  else if (at === state.index) index = Math.min(index, items.length - 1);
  return {
    ...state,
    items,
    index,
    played: state.played.filter((id) => id !== removed.id),
    history: state.history.filter((id) => id !== removed.id),
  };
}

/** Move one entry; the current song stays the current song. */
export function moveItem(state: QueueState, from: number, to: number): QueueState {
  const n = state.items.length;
  if (from < 0 || from >= n || to < 0 || to >= n || from === to) return state;
  const cur = currentTrack(state);
  const items = state.items.slice();
  const [moved] = items.splice(from, 1);
  items.splice(to, 0, moved);
  return { ...state, items, index: cur ? items.findIndex((t) => t.id === cur.id) : -1 };
}

export function clearQueue(state: QueueState): QueueState {
  return { ...state, items: [], index: -1, played: [], history: [] };
}

/** Jump straight to a song in the queue. */
export function jumpTo(state: QueueState, at: number): QueueState {
  if (at < 0 || at >= state.items.length) return state;
  const prev = currentTrack(state);
  const target = state.items[at];
  const played = state.played.includes(target.id) ? state.played : [...state.played, target.id];
  const history = prev && prev.id !== target.id ? [...state.history, prev.id] : state.history;
  return { ...state, index: at, played, history };
}

export function toggleShuffle(state: QueueState): QueueState {
  return withCurrentPlayed({ ...state, shuffle: !state.shuffle });
}

export function cycleRepeat(state: QueueState): QueueState {
  const repeat: Repeat = state.repeat === "off" ? "all" : state.repeat === "all" ? "one" : "off";
  return { ...state, repeat };
}

function pickRandom(candidates: number[], rng: Rng): number {
  const i = Math.min(candidates.length - 1, Math.floor(rng() * candidates.length));
  return candidates[i];
}

/**
 * Go to the next song.
 * auto = the song just ended by itself. Manual = the person pressed Next.
 * - Repeat one + auto: replay the same song.
 * - End of the queue: with Repeat all it wraps; when a song ends by itself with Repeat off it stops;
 *   pressing Next at the end wraps to the start.
 */
export function advance(state: QueueState, auto: boolean, rng: Rng = Math.random): Step {
  const n = state.items.length;
  if (n === 0 || state.index < 0) return { state, action: "stop" };
  if (auto && state.repeat === "one") return { state, action: "restart" };

  const cur = state.items[state.index];

  if (state.shuffle && n > 1) {
    const unplayed = state.items.map((_, i) => i).filter((i) => !state.played.includes(state.items[i].id));
    if (unplayed.length > 0) {
      const index = pickRandom(unplayed, rng);
      return {
        state: { ...state, index, played: [...state.played, state.items[index].id], history: [...state.history, cur.id] },
        action: "play",
      };
    }
    if (auto && state.repeat !== "all") return { state, action: "stop" };
    const others = state.items.map((_, i) => i).filter((i) => i !== state.index);
    const index = pickRandom(others, rng);
    return {
      state: { ...state, index, played: [cur.id, state.items[index].id].filter((v, i, a) => a.indexOf(v) === i), history: [...state.history, cur.id] },
      action: "play",
    };
  }

  if (state.index + 1 < n) {
    const index = state.index + 1;
    return {
      state: { ...state, index, played: [...state.played, state.items[index].id], history: [...state.history, cur.id] },
      action: "play",
    };
  }
  if (auto && state.repeat !== "all") return { state, action: "stop" };
  if (n === 1) return { state, action: "restart" };
  return {
    state: { ...state, index: 0, played: [state.items[0].id], history: [...state.history, cur.id] },
    action: "play",
  };
}

/** Go back: restart the song when it has played a few seconds, otherwise step to the one before. */
export function retreat(state: QueueState, currentTime: number): Step {
  const n = state.items.length;
  if (n === 0 || state.index < 0) return { state, action: "stop" };
  if (currentTime > RESTART_AFTER_SECONDS) return { state, action: "restart" };

  if (state.shuffle && state.history.length > 0) {
    const backId = state.history[state.history.length - 1];
    const index = state.items.findIndex((t) => t.id === backId);
    const history = state.history.slice(0, -1);
    if (index >= 0) return { state: { ...state, index, history }, action: "play" };
    return retreat({ ...state, history }, currentTime);
  }
  if (state.index > 0) return { state: { ...state, index: state.index - 1 }, action: "play" };
  if (state.repeat === "all" && n > 1) return { state: { ...state, index: n - 1 }, action: "play" };
  return { state, action: "restart" };
}

/** What the browser keeps between visits: only ids and settings, never the songs themselves. */
export type SavedQueue = { ids: string[]; index: number; repeat: Repeat; shuffle: boolean };

export function snapshot(state: QueueState): SavedQueue {
  return { ids: state.items.map((t) => t.id), index: state.index, repeat: state.repeat, shuffle: state.shuffle };
}

/** Rebuild the queue from saved ids using whatever songs are available now. Missing songs are dropped. */
export function restore(saved: unknown, available: Track[]): QueueState {
  const base = emptyQueue();
  if (!saved || typeof saved !== "object") return base;
  const s = saved as Partial<SavedQueue>;
  const byId = new Map(available.map((t) => [t.id, t]));
  const ids = Array.isArray(s.ids) ? s.ids.filter((x): x is string => typeof x === "string") : [];
  const items = ids.map((id) => byId.get(id)).filter((t): t is Track => Boolean(t));
  const repeat: Repeat = s.repeat === "all" || s.repeat === "one" ? s.repeat : "off";
  const shuffle = s.shuffle === true;
  if (items.length === 0) return { ...base, repeat, shuffle };
  const wantedId = typeof s.index === "number" ? ids[s.index] : undefined;
  const at = wantedId ? items.findIndex((t) => t.id === wantedId) : -1;
  return withCurrentPlayed({ ...base, items, index: at >= 0 ? at : 0, repeat, shuffle });
}
