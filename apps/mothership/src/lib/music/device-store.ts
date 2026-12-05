/**
 * Songs the owner picked on this device, kept in this browser only (IndexedDB).
 * Nothing is uploaded anywhere. If the browser blocks IndexedDB the songs last until the tab closes.
 */
export type SavedSong = {
  id: string;
  kind: "file" | "link";
  title: string;
  artist?: string;
  album?: string;
  /** file: the song itself */
  blob?: Blob;
  cover?: Blob;
  /** link: the address to stream */
  url?: string;
  addedAt: number;
};

const DB_NAME = "utcos-mothership-player";
const STORE = "songs";

let dbPromise: Promise<IDBDatabase | null> | null = null;
let memory: SavedSong[] = [];

function open(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function allSongs(): Promise<SavedSong[]> {
  const db = await open();
  if (!db) return memory.slice();
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
      req.onsuccess = () => resolve(((req.result as SavedSong[]) ?? []).sort((a, b) => a.addedAt - b.addedAt));
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function putSong(song: SavedSong): Promise<boolean> {
  const db = await open();
  if (!db) {
    memory = memory.filter((s) => s.id !== song.id).concat(song);
    return false; // not saved for next visit
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(song);
      tx.oncomplete = () => resolve(true);
      tx.onerror = tx.onabort = () => {
        memory = memory.filter((s) => s.id !== song.id).concat(song);
        resolve(false);
      };
    } catch {
      memory = memory.filter((s) => s.id !== song.id).concat(song);
      resolve(false);
    }
  });
}

export async function deleteSong(id: string): Promise<void> {
  memory = memory.filter((s) => s.id !== id);
  const db = await open();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
