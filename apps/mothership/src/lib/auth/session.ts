import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { normalizeEmail } from "./config.ts";

/**
 * Stateless owner session token: v1.<payload base64url>.<HMAC-SHA256 base64url>.
 * Signed with a key derived from MOTHERSHIP_SESSION_SECRET. Rotating that secret
 * signs every device out. Changing MOTHERSHIP_OWNER_EMAIL also invalidates sessions.
 */

export const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours
const TOKEN_VERSION = "v1";
const MAX_TOKEN_LENGTH = 2048;

export type SessionPayload = { v: 1; sub: string; iat: number; exp: number; sid: string };

export type VerifyResult =
  | { ok: true; payload: SessionPayload }
  | { ok: false; reason: "missing" | "malformed" | "bad-signature" | "expired" | "not-owner" | "not-yet-valid" };

export function sessionCookieName(secure: boolean): string {
  // __Host- requires Secure, Path=/ and no Domain; that pins the cookie to this exact origin.
  return secure ? "__Host-ms_owner_session" : "ms_owner_session";
}

function signingKey(secret: string): Buffer {
  return createHmac("sha256", secret).update("utc-os-mothership-owner-session-v1").digest();
}

function sign(data: string, secret: string): string {
  return createHmac("sha256", signingKey(secret)).update(data).digest("base64url");
}

export function createSessionToken(opts: {
  ownerEmail: string;
  secret: string;
  nowSeconds?: number;
  ttlSeconds?: number;
}): { token: string; payload: SessionPayload } {
  const iat = Math.floor(opts.nowSeconds ?? Date.now() / 1000);
  const payload: SessionPayload = {
    v: 1,
    sub: normalizeEmail(opts.ownerEmail),
    iat,
    exp: iat + (opts.ttlSeconds ?? SESSION_TTL_SECONDS),
    sid: randomBytes(12).toString("base64url"),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const data = `${TOKEN_VERSION}.${body}`;
  return { token: `${data}.${sign(data, opts.secret)}`, payload };
}

export function verifySessionToken(
  token: string | undefined | null,
  opts: { ownerEmail: string; secret: string; nowSeconds?: number },
): VerifyResult {
  if (!token) return { ok: false, reason: "missing" };
  if (token.length > MAX_TOKEN_LENGTH) return { ok: false, reason: "malformed" };
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) return { ok: false, reason: "malformed" };

  const expected = Buffer.from(sign(`${parts[0]}.${parts[1]}`, opts.secret));
  const given = Buffer.from(parts[2]);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { ok: false, reason: "bad-signature" };
  }

  let payload: SessionPayload;
  try {
    payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (
    !payload ||
    payload.v !== 1 ||
    typeof payload.sub !== "string" ||
    !Number.isInteger(payload.iat) ||
    !Number.isInteger(payload.exp)
  ) {
    return { ok: false, reason: "malformed" };
  }

  const now = Math.floor(opts.nowSeconds ?? Date.now() / 1000);
  if (payload.iat > now + 60) return { ok: false, reason: "not-yet-valid" };
  if (payload.exp <= now) return { ok: false, reason: "expired" };
  if (payload.exp - payload.iat > SESSION_TTL_SECONDS) return { ok: false, reason: "malformed" };

  const a = Buffer.from(payload.sub);
  const b = Buffer.from(normalizeEmail(opts.ownerEmail));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "not-owner" };

  return { ok: true, payload };
}

/** Constant-time comparison for the submitted email against the single allowlisted owner. */
export function isOwnerEmail(candidate: string, ownerEmail: string): boolean {
  const a = Buffer.from(normalizeEmail(candidate ?? ""));
  const b = Buffer.from(normalizeEmail(ownerEmail));
  if (a.length !== b.length) {
    timingSafeEqual(b, b);
    return false;
  }
  return timingSafeEqual(a, b);
}
