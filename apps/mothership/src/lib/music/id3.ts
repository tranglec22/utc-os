/**
 * Small ID3v2 reader (v2.3 and v2.4) for song title, artist, album and embedded cover.
 * Works on plain bytes so it runs both in the browser (picked files) and on the server (media folder).
 * Anything it cannot read is simply left out; it never throws.
 */
export type Id3Tags = {
  title?: string;
  artist?: string;
  album?: string;
  picture?: { mime: string; data: Uint8Array };
};

/** Total tag length in bytes (header included) from the first 10 bytes, or 0 when there is no ID3v2 tag. */
export function id3TagLength(head: Uint8Array): number {
  if (head.length < 10) return 0;
  if (head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return 0;
  const major = head[3];
  if (major !== 3 && major !== 4) return 0;
  const size = syncsafe(head, 6);
  if (size < 0) return 0;
  const footer = major === 4 && (head[5] & 0x10) !== 0 ? 10 : 0;
  return 10 + size + footer;
}

function syncsafe(b: Uint8Array, o: number): number {
  if ((b[o] | b[o + 1] | b[o + 2] | b[o + 3]) & 0x80) return -1;
  return (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3];
}

function plain32(b: Uint8Array, o: number): number {
  return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
}

function decode(encoding: number, bytes: Uint8Array): string {
  try {
    let text: string;
    if (encoding === 1) {
      const le = bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe;
      const be = bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff;
      const body = le || be ? bytes.subarray(2) : bytes;
      text = new TextDecoder(be ? "utf-16be" : "utf-16le").decode(body);
    } else if (encoding === 2) text = new TextDecoder("utf-16be").decode(bytes);
    else if (encoding === 3) text = new TextDecoder("utf-8").decode(bytes);
    else text = new TextDecoder("latin1").decode(bytes);
    return text.split("\u0000")[0].trim();
  } catch {
    return "";
  }
}

function textFrame(data: Uint8Array): string {
  if (data.length < 2) return "";
  return decode(data[0], data.subarray(1));
}

/** Index just past the end-of-string marker for the given encoding. */
function terminatorEnd(enc: number, data: Uint8Array, from: number): number {
  if (enc === 1 || enc === 2) {
    for (let i = from; i + 1 < data.length; i += 2) if (data[i] === 0 && data[i + 1] === 0) return i + 2;
    return data.length;
  }
  for (let i = from; i < data.length; i++) if (data[i] === 0) return i + 1;
  return data.length;
}

function pictureFrame(data: Uint8Array): Id3Tags["picture"] | undefined {
  if (data.length < 4) return undefined;
  const enc = data[0];
  let i = 1;
  let mimeEnd = i;
  while (mimeEnd < data.length && data[mimeEnd] !== 0) mimeEnd++;
  const mime = new TextDecoder("latin1").decode(data.subarray(i, mimeEnd)).trim().toLowerCase();
  i = mimeEnd + 1; // skip mime terminator
  i += 1; // picture type
  i = terminatorEnd(enc, data, i); // description
  if (i >= data.length) return undefined;
  const image = data.subarray(i);
  const sniffed =
    image[0] === 0xff && image[1] === 0xd8 ? "image/jpeg" : image[0] === 0x89 && image[1] === 0x50 ? "image/png" : image[0] === 0x52 && image[1] === 0x49 ? "image/webp" : "";
  const type = sniffed || (mime === "image/jpg" ? "image/jpeg" : mime);
  if (!/^image\/(jpeg|png|webp|gif)$/.test(type)) return undefined;
  return { mime: type, data: image };
}

export function readId3(bytes: Uint8Array): Id3Tags {
  const out: Id3Tags = {};
  const total = id3TagLength(bytes);
  if (total === 0) return out;
  const major = bytes[3];
  const flags = bytes[5];
  const end = Math.min(bytes.length, total);
  let pos = 10;
  if (flags & 0x40 && pos + 4 <= end) {
    // extended header
    const ext = major === 4 ? syncsafe(bytes, pos) : plain32(bytes, pos) + 4;
    if (ext > 0) pos += ext;
  }
  while (pos + 10 <= end) {
    if (bytes[pos] === 0) break; // padding
    const id = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
    const size = major === 4 ? syncsafe(bytes, pos + 4) : plain32(bytes, pos + 4);
    if (size < 0 || pos + 10 + size > end) break;
    const data = bytes.subarray(pos + 10, pos + 10 + size);
    if (id === "TIT2" && !out.title) out.title = textFrame(data) || undefined;
    else if (id === "TPE1" && !out.artist) out.artist = textFrame(data) || undefined;
    else if (id === "TALB" && !out.album) out.album = textFrame(data) || undefined;
    else if (id === "APIC" && !out.picture) out.picture = pictureFrame(data);
    pos += 10 + size;
  }
  return out;
}
