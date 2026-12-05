import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { deflateSync } from "node:zlib";

/**
 * Test-only media for the player tests. These are synthetic sine tones and a generated gradient picture,
 * written to the system temp folder at test time. They are NOT songs or cover art and are never committed.
 */
export const E2E_MEDIA_DIR = path.join(tmpdir(), "mothership-e2e-media");

export const E2E_TONES = [
  { file: "01 - Test Tone A.wav", hz: 440, seconds: 40 },
  { file: "02 - Test Tone B.wav", hz: 554, seconds: 30 },
  { file: "03 - Test Tone C.wav", hz: 659, seconds: 20 },
];

function wav(hz: number, seconds: number): Buffer {
  const rate = 8000;
  const n = rate * seconds;
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * 6000), i * 2);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
/** A purple-to-gold diagonal gradient, so the cover slot can show a real picture in tests. */
function gradientPng(size = 240): Buffer {
  const rows: Buffer[] = [];
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 3);
    for (let x = 0; x < size; x++) {
      const t = (x + y) / (2 * size);
      row[1 + x * 3] = Math.round(70 + t * 160);
      row[2 + x * 3] = Math.round(30 + t * 130);
      row[3 + x * 3] = Math.round(140 - t * 60);
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export function ensureE2eMedia(): string {
  if (existsSync(path.join(E2E_MEDIA_DIR, "library.json"))) return E2E_MEDIA_DIR;
  mkdirSync(E2E_MEDIA_DIR, { recursive: true });
  for (const t of E2E_TONES) writeFileSync(path.join(E2E_MEDIA_DIR, t.file), wav(t.hz, t.seconds));
  writeFileSync(path.join(E2E_MEDIA_DIR, "01 - Test Tone A.png"), gradientPng());
  writeFileSync(path.join(E2E_MEDIA_DIR, "notes.txt"), "not audio; must never be listed");
  writeFileSync(
    path.join(E2E_MEDIA_DIR, "library.json"),
    JSON.stringify({
      tracks: E2E_TONES.map((t, i) => ({ file: t.file, title: `Test Tone ${"ABC"[i]} (${t.hz} Hz)`, artist: "Test signal, not music", album: "Player test tones" })),
    }),
  );
  return E2E_MEDIA_DIR;
}

export function tonePath(i: number): string {
  return path.join(E2E_MEDIA_DIR, E2E_TONES[i].file);
}
