import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";

/**
 * Owner passphrase hashing (server-only).
 * Format: scrypt$v1$<N>$<r>$<p>$<salt base64url>$<hash base64url>
 * The plain passphrase is never stored; only this hash goes in MOTHERSHIP_OWNER_PASSWORD_HASH.
 */

const PREFIX = "scrypt";
const VERSION = "v1";
const KEY_LENGTH = 32;
const DEFAULT_PARAMS = { N: 32768, r: 8, p: 1 };
export const MIN_PASSPHRASE_LENGTH = 12;
const MAX_PASSPHRASE_LENGTH = 1024;

function scrypt(password: string, salt: Buffer, N: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, KEY_LENGTH, { N, r, p, maxmem: 128 * N * r * 2 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

type Parsed = { N: number; r: number; p: number; salt: Buffer; hash: Buffer };

function parse(encoded: string): Parsed | null {
  if (typeof encoded !== "string") return null;
  const parts = encoded.trim().split("$");
  if (parts.length !== 7 || parts[0] !== PREFIX || parts[1] !== VERSION) return null;
  const [N, r, p] = parts.slice(2, 5).map((value) => Number(value));
  if (![N, r, p].every((n) => Number.isInteger(n) && n > 0)) return null;
  // N must be a power of two, and keep work factors in a sane range.
  if (N < 16384 || N > 1048576 || (N & (N - 1)) !== 0 || r > 32 || p > 16) return null;
  const salt = Buffer.from(parts[5], "base64url");
  const hash = Buffer.from(parts[6], "base64url");
  if (salt.length < 16 || hash.length !== KEY_LENGTH) return null;
  return { N, r, p, salt, hash };
}

export function isValidPasswordHash(encoded: string | undefined): boolean {
  return typeof encoded === "string" && parse(encoded) !== null;
}

export async function hashPassword(password: string): Promise<string> {
  if (typeof password !== "string" || password.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
  }
  if (password.length > MAX_PASSPHRASE_LENGTH) throw new Error("Passphrase is too long.");
  const { N, r, p } = DEFAULT_PARAMS;
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, N, r, p);
  return [PREFIX, VERSION, N, r, p, salt.toString("base64url"), hash.toString("base64url")].join("$");
}

/** Constant-time verify. Returns false (never throws) for malformed hashes or inputs. */
export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const parsed = parse(encoded);
  if (!parsed || typeof password !== "string" || password.length === 0 || password.length > MAX_PASSPHRASE_LENGTH) {
    return false;
  }
  try {
    const candidate = await scrypt(password, parsed.salt, parsed.N, parsed.r, parsed.p);
    return candidate.length === parsed.hash.length && timingSafeEqual(candidate, parsed.hash);
  } catch {
    return false;
  }
}
