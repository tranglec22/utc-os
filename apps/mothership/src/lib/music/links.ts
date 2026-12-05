/**
 * Turns something the owner pastes into a playable address.
 * Accepts a direct https link to an audio file, or a Google Drive file link.
 * Google Drive streaming is best-effort: Google can refuse it, and then the player says so.
 */
export type LinkResult =
  | { ok: true; kind: "audio" | "drive"; url: string; title: string }
  | { ok: false; reason: string };

const AUDIO_EXT = /\.(mp3|m4a|aac|wav|flac|ogg|oga|opus|weba)$/i;

export function driveFileId(text: string): string | null {
  const patterns = [/\/file\/d\/([\w-]{20,})/, /\/d\/([\w-]{20,})/, /[?&]id=([\w-]{20,})/];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) return m[1];
  }
  return null;
}

export function driveStreamUrl(id: string): string {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download`;
}

function titleFromUrl(url: URL): string {
  const last = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() ?? "");
  const base = last.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_]+/g, " ").trim();
  return base || url.hostname;
}

export function parseTrackLink(input: string): LinkResult {
  const raw = (input ?? "").trim();
  if (!raw) return { ok: false, reason: "Paste a link first." };
  if (/\/folders\//.test(raw) || /\/drive\/(u\/\d+\/)?(my-drive|shared)/.test(raw)) {
    return { ok: false, reason: "That is a folder link. Paste a link to one song, or put the songs in your media folder." };
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: "That does not look like a web link." };
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    return { ok: false, reason: "Only https links work (they stay private and load on a phone)." };
  }
  if (url.hostname === "drive.google.com" || url.hostname === "docs.google.com") {
    const id = driveFileId(raw);
    if (!id) return { ok: false, reason: "Could not find a Google Drive file in that link." };
    return { ok: true, kind: "drive", url: driveStreamUrl(id), title: "Google Drive song" };
  }
  if (!AUDIO_EXT.test(url.pathname)) {
    return { ok: false, reason: "The link should end in a song file such as .mp3, .m4a, .wav or .flac." };
  }
  return { ok: true, kind: "audio", url: url.toString(), title: titleFromUrl(url) };
}
