import { createHash } from "node:crypto";
import { closeSync, openSync, readSync, realpathSync, statSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Track } from "./types.ts";
import { id3TagLength, readId3, type Id3Tags } from "./id3.ts";

/**
 * Server-side song sources. Nothing here is built into the app: songs come only from
 *   MOTHERSHIP_MEDIA_DIR       a folder on the machine running the app
 *   MOTHERSHIP_MEDIA_URLS      a list of https links to song files
 *   MOTHERSHIP_MEDIA_MANIFEST  optional library.json with titles, artists and cover art
 * If none is set the library is empty and the player says so.
 */

export const AUDIO_TYPES: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".wav": "audio/wav",
  ".flac": "audio/flac",
  ".ogg": "audio/ogg",
  ".oga": "audio/ogg",
  ".opus": "audio/ogg",
  ".weba": "audio/webm",
};
export const IMAGE_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

const MAX_TRACKS = 2000;
const MAX_DEPTH = 3;
const MAX_TAG_BYTES = 12 * 1024 * 1024;
const COVER_BASENAMES = ["cover", "folder", "front", "album", "art"];

export type UrlEntry = { url: string; title?: string; artist?: string; album?: string; cover?: string };
export type MediaConfig = { dir?: string; urls: UrlEntry[]; manifestPath?: string; warnings: string[] };

export type LibraryInfo = {
  tracks: Track[];
  folder: { configured: boolean; readable: boolean; count: number };
  urls: { configured: boolean; count: number };
  warnings: string[];
};

function isHttpsOrLocal(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1"));
  } catch {
    return false;
  }
}

/** Accepts a JSON array (strings or {url,title,...}) or plain lines / commas. Bad entries are reported, not played. */
export function parseUrlList(raw: string | undefined): { entries: UrlEntry[]; warnings: string[] } {
  const entries: UrlEntry[] = [];
  const warnings: string[] = [];
  const text = (raw ?? "").trim();
  if (!text) return { entries, warnings };
  let items: unknown[];
  if (text.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(text);
      items = Array.isArray(parsed) ? parsed : [];
    } catch {
      return { entries, warnings: ["MOTHERSHIP_MEDIA_URLS looks like JSON but could not be read."] };
    }
  } else {
    items = text.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
  }
  for (const item of items) {
    const obj = typeof item === "string" ? { url: item } : item && typeof item === "object" ? (item as Record<string, unknown>) : null;
    const url = obj && typeof obj.url === "string" ? obj.url.trim() : "";
    if (!url || !isHttpsOrLocal(url)) {
      warnings.push("One link in MOTHERSHIP_MEDIA_URLS was skipped (it must be an https link).");
      continue;
    }
    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
    const cover = str(obj?.cover);
    entries.push({
      url,
      title: str(obj?.title),
      artist: str(obj?.artist),
      album: str(obj?.album),
      cover: cover && isHttpsOrLocal(cover) ? cover : undefined,
    });
  }
  return { entries, warnings };
}

export function readMediaConfig(env: Record<string, string | undefined> = process.env): MediaConfig {
  const dir = env.MOTHERSHIP_MEDIA_DIR?.trim() || undefined;
  const { entries, warnings } = parseUrlList(env.MOTHERSHIP_MEDIA_URLS);
  return {
    dir: dir && path.isAbsolute(dir) ? dir : undefined,
    urls: entries,
    manifestPath: env.MOTHERSHIP_MEDIA_MANIFEST?.trim() || undefined,
    warnings: dir && !path.isAbsolute(dir) ? [...warnings, "MOTHERSHIP_MEDIA_DIR must be a full path starting with /."] : warnings,
  };
}

/* ---------- ids ---------- */

export function fileTrackId(rel: string): string {
  return "f" + Buffer.from(rel, "utf8").toString("base64url");
}
export function relFromFileId(id: string): string | null {
  if (!/^f[A-Za-z0-9_-]+$/.test(id) || id.length > 1500) return null;
  try {
    const rel = Buffer.from(id.slice(1), "base64url").toString("utf8");
    return rel.length > 0 && !rel.includes("\u0000") ? rel : null;
  } catch {
    return null;
  }
}
export function urlTrackId(url: string): string {
  return "u" + createHash("sha1").update(url).digest("hex").slice(0, 16);
}

/* ---------- safe file access ---------- */

/** Resolves a path inside the media folder. Returns null for anything that escapes it (.., symlinks, hidden files, wrong type). */
export function resolveInside(dir: string, rel: string, allowed: Record<string, string>): { full: string; type: string } | null {
  if (!rel || rel.includes("\u0000") || path.isAbsolute(rel)) return null;
  const parts = rel.split(/[\\/]/);
  if (parts.some((p) => p === ".." || p === "." || p === "" || p.startsWith("."))) return null;
  const ext = path.extname(rel).toLowerCase();
  const type = allowed[ext];
  if (!type) return null;
  try {
    const root = realpathSync(dir);
    const full = realpathSync(path.join(root, ...parts));
    if (full !== root && !full.startsWith(root + path.sep)) return null;
    if (!statSync(full).isFile()) return null;
    return { full, type };
  } catch {
    return null;
  }
}

/* ---------- range requests ---------- */

export type ByteRange = { start: number; end: number };
/** Parses a single "bytes=a-b" range. null = no range asked. "invalid" = not satisfiable. */
export function parseRange(header: string | null | undefined, size: number): ByteRange | null | "invalid" {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return null; // multi-range or odd syntax: serve the whole file
  const [, a, b] = m;
  if (a === "" && b === "") return "invalid";
  let start: number;
  let end: number;
  if (a === "") {
    const n = Number(b);
    if (n === 0) return "invalid";
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(a);
    end = b === "" ? size - 1 : Math.min(Number(b), size - 1);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return "invalid";
  return { start, end };
}

/* ---------- reading song info ---------- */

function readHead(full: string): Uint8Array {
  const fd = openSync(full, "r");
  try {
    const head = Buffer.alloc(10);
    const got = readSync(fd, head, 0, 10, 0);
    if (got < 10) return new Uint8Array(0);
    const len = id3TagLength(head);
    if (len === 0 || len > MAX_TAG_BYTES) return new Uint8Array(0);
    const buf = Buffer.alloc(len);
    const read = readSync(fd, buf, 0, len, 0);
    return new Uint8Array(buf.buffer, buf.byteOffset, read);
  } finally {
    closeSync(fd);
  }
}

const tagCache = new Map<string, { sig: string; tags: Id3Tags }>();
export function tagsFor(full: string): Id3Tags {
  try {
    const st = statSync(full);
    const sig = `${st.size}:${st.mtimeMs}`;
    const hit = tagCache.get(full);
    if (hit && hit.sig === sig) return hit.tags;
    const tags = path.extname(full).toLowerCase() === ".mp3" ? readId3(readHead(full)) : {};
    if (tagCache.size > 4000) tagCache.clear();
    tagCache.set(full, { sig, tags });
    return tags;
  } catch {
    return {};
  }
}

export function cleanTitle(file: string): string {
  const base = path.basename(file, path.extname(file));
  const cleaned = base.replace(/^\s*\d{1,3}\s*[-._)]\s*/, "").replace(/_+/g, " ").trim();
  return cleaned || base;
}

function walk(dir: string, rel: string, depth: number, out: string[]) {
  if (out.length >= MAX_TRACKS || depth > MAX_DEPTH) return;
  let names: import("node:fs").Dirent[];
  try {
    names = readdirSync(path.join(dir, rel), { withFileTypes: true });
  } catch {
    return;
  }
  names.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  for (const d of names) {
    if (d.name.startsWith(".")) continue;
    const childRel = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) walk(dir, childRel, depth + 1, out);
    else if (d.isFile() && AUDIO_TYPES[path.extname(d.name).toLowerCase()]) out.push(childRel);
    if (out.length >= MAX_TRACKS) return;
  }
}

/** Looks for <song>.jpg, cover.jpg, folder.png ... next to the song. Returns a path relative to the folder. */
export function sidecarCover(dir: string, rel: string): string | null {
  const parent = path.posix.dirname(rel.replace(/\\/g, "/"));
  const stem = path.posix.basename(rel, path.extname(rel));
  const names = [stem, ...COVER_BASENAMES];
  for (const n of names) {
    for (const ext of Object.keys(IMAGE_TYPES)) {
      const candidate = parent === "." ? `${n}${ext}` : `${parent}/${n}${ext}`;
      if (resolveInside(dir, candidate, IMAGE_TYPES)) return candidate;
    }
  }
  return null;
}

type ManifestTrack = { file?: string; url?: string; title?: string; artist?: string; album?: string; cover?: string };

export function parseManifest(raw: string): { tracks: ManifestTrack[]; warning?: string } {
  try {
    const data: unknown = JSON.parse(raw);
    const list = Array.isArray(data) ? data : data && typeof data === "object" && Array.isArray((data as { tracks?: unknown }).tracks) ? (data as { tracks: unknown[] }).tracks : null;
    if (!list) return { tracks: [], warning: "library.json needs a \"tracks\" list." };
    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
    const tracks: ManifestTrack[] = [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const t: ManifestTrack = { file: str(o.file), url: str(o.url), title: str(o.title), artist: str(o.artist), album: str(o.album), cover: str(o.cover) };
      if (t.file || t.url) tracks.push(t);
    }
    return { tracks };
  } catch {
    return { tracks: [], warning: "library.json could not be read (check the commas and quotes)." };
  }
}

function coverUrlForFile(id: string): string {
  return `/api/music/cover/${id}`;
}

/** Builds the full owner library from the three sources. Safe to call per request; tag reads are cached. */
export function buildLibrary(config: MediaConfig): LibraryInfo {
  const warnings = [...config.warnings];
  const tracks: Track[] = [];
  const seen = new Set<string>();
  let folderReadable = false;
  let folderCount = 0;

  let manifest: ManifestTrack[] = [];
  const manifestPath = config.manifestPath ?? (config.dir ? path.join(config.dir, "library.json") : undefined);
  if (manifestPath) {
    try {
      const parsed = parseManifest(readFileSync(/*turbopackIgnore: true*/ manifestPath, "utf8"));
      manifest = parsed.tracks;
      if (parsed.warning) warnings.push(parsed.warning);
    } catch (e) {
      if (config.manifestPath) warnings.push("The library.json you pointed to could not be opened.");
      void e;
    }
  }

  const addFile = (rel: string, meta?: ManifestTrack) => {
    if (!config.dir) return;
    const found = resolveInside(config.dir, rel, AUDIO_TYPES);
    if (!found) {
      warnings.push(`A listed song file was not found in the media folder: ${rel}`);
      return;
    }
    const id = fileTrackId(rel.replace(/\\/g, "/"));
    if (seen.has(id)) return;
    seen.add(id);
    const tags = tagsFor(found.full);
    let cover: string | undefined;
    if (meta?.cover) {
      if (isHttpsOrLocal(meta.cover)) cover = meta.cover;
      else if (resolveInside(config.dir, meta.cover, IMAGE_TYPES)) cover = coverUrlForFile(id);
    }
    if (!cover && (sidecarCover(config.dir, rel) || tags.picture)) cover = coverUrlForFile(id);
    tracks.push({
      id,
      title: meta?.title ?? tags.title ?? cleanTitle(rel),
      artist: meta?.artist ?? tags.artist,
      album: meta?.album ?? tags.album,
      src: `/api/music/file/${id}`,
      coverSrc: cover,
      origin: "folder",
    });
    folderCount += 1;
  };

  const addUrl = (entry: UrlEntry) => {
    const id = urlTrackId(entry.url);
    if (seen.has(id)) return;
    seen.add(id);
    let fallback = "Song";
    try {
      fallback = cleanTitle(decodeURIComponent(new URL(entry.url).pathname)) || fallback;
    } catch {
      /* keep default */
    }
    tracks.push({ id, title: entry.title ?? fallback, artist: entry.artist, album: entry.album, src: entry.url, coverSrc: entry.cover, origin: "url" });
  };

  if (config.dir) {
    try {
      folderReadable = statSync(config.dir).isDirectory();
    } catch {
      folderReadable = false;
    }
    if (!folderReadable) warnings.push("MOTHERSHIP_MEDIA_DIR is set but the folder could not be opened.");
  }

  // Songs the manifest lists come first, in its order, then everything else found in the folder.
  for (const m of manifest) {
    if (m.file && folderReadable) addFile(m.file, m);
    else if (m.url && isHttpsOrLocal(m.url)) addUrl({ url: m.url, title: m.title, artist: m.artist, album: m.album, cover: m.cover && isHttpsOrLocal(m.cover) ? m.cover : undefined });
  }
  if (config.dir && folderReadable) {
    const files: string[] = [];
    walk(config.dir, "", 0, files);
    for (const f of files) addFile(f);
    if (files.length >= MAX_TRACKS) warnings.push(`Only the first ${MAX_TRACKS} songs are listed.`);
  }
  for (const u of config.urls) addUrl(u);

  return {
    tracks,
    folder: { configured: Boolean(config.dir), readable: folderReadable, count: folderCount },
    urls: { configured: config.urls.length > 0 || manifest.some((m) => m.url), count: tracks.filter((t) => t.origin === "url").length },
    warnings: Array.from(new Set(warnings)),
  };
}

export type CoverResult = { kind: "file"; full: string; type: string } | { kind: "bytes"; data: Uint8Array; type: string };

/** Finds cover art for a folder song: manifest cover, then a picture next to it, then the picture inside the file. */
export function findCover(config: MediaConfig, id: string): CoverResult | null {
  if (!config.dir) return null;
  const rel = relFromFileId(id);
  if (!rel) return null;
  const song = resolveInside(config.dir, rel, AUDIO_TYPES);
  if (!song) return null;

  const manifestPath = config.manifestPath ?? path.join(config.dir, "library.json");
  try {
    const { tracks } = parseManifest(readFileSync(/*turbopackIgnore: true*/ manifestPath, "utf8"));
    const entry = tracks.find((t) => t.file && t.file.replace(/\\/g, "/") === rel);
    if (entry?.cover && !isHttpsOrLocal(entry.cover)) {
      const img = resolveInside(config.dir, entry.cover, IMAGE_TYPES);
      if (img) return { kind: "file", ...img };
    }
  } catch {
    /* no manifest */
  }

  const side = sidecarCover(config.dir, rel);
  if (side) {
    const img = resolveInside(config.dir, side, IMAGE_TYPES);
    if (img) return { kind: "file", ...img };
  }

  if (path.extname(song.full).toLowerCase() === ".mp3") {
    const pic = readId3(readHead(song.full)).picture;
    if (pic) return { kind: "bytes", data: pic.data, type: pic.mime };
  }
  return null;
}
