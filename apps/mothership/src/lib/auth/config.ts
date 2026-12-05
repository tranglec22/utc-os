import { isValidPasswordHash } from "./password.ts";

/** Names of the server-only environment variables. Values never reach the browser. */
export const AUTH_ENV = {
  ownerEmail: "MOTHERSHIP_OWNER_EMAIL",
  passwordHash: "MOTHERSHIP_OWNER_PASSWORD_HASH",
  sessionSecret: "MOTHERSHIP_SESSION_SECRET",
  allowInsecureCookie: "MOTHERSHIP_ALLOW_INSECURE_COOKIE",
} as const;

export const MIN_SESSION_SECRET_LENGTH = 32;

/** Placeholder values shipped in .env.example. They must never unlock anything. */
const PLACEHOLDER_MARKERS = ["replace-with", "changeme", "change-me", "example.com", "placeholder"];

export type AuthConfig =
  | {
      configured: true;
      ownerEmail: string;
      passwordHash: string;
      sessionSecret: string;
      secureCookie: boolean;
    }
  | { configured: false; problems: string[] };

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function looksLikePlaceholder(value: string): boolean {
  const lower = value.toLowerCase();
  return PLACEHOLDER_MARKERS.some((marker) => lower.includes(marker));
}

/**
 * Reads the owner-login configuration. Safe default: anything missing, malformed,
 * or still a placeholder returns { configured: false } and the app stays locked.
 */
export function readAuthConfig(env: Record<string, string | undefined> = process.env): AuthConfig {
  const problems: string[] = [];
  const rawEmail = env[AUTH_ENV.ownerEmail]?.trim() ?? "";
  const passwordHash = env[AUTH_ENV.passwordHash]?.trim() ?? "";
  const sessionSecret = env[AUTH_ENV.sessionSecret] ?? "";

  if (!rawEmail) problems.push(`${AUTH_ENV.ownerEmail} is not set`);
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) problems.push(`${AUTH_ENV.ownerEmail} is not an email address`);
  else if (looksLikePlaceholder(rawEmail)) problems.push(`${AUTH_ENV.ownerEmail} is still a placeholder`);

  if (!passwordHash) problems.push(`${AUTH_ENV.passwordHash} is not set`);
  else if (!isValidPasswordHash(passwordHash)) problems.push(`${AUTH_ENV.passwordHash} is not a valid scrypt hash`);

  if (!sessionSecret) problems.push(`${AUTH_ENV.sessionSecret} is not set`);
  else if (sessionSecret.length < MIN_SESSION_SECRET_LENGTH)
    problems.push(`${AUTH_ENV.sessionSecret} must be at least ${MIN_SESSION_SECRET_LENGTH} characters`);
  else if (looksLikePlaceholder(sessionSecret)) problems.push(`${AUTH_ENV.sessionSecret} is still a placeholder`);

  if (problems.length > 0) return { configured: false, problems };

  return {
    configured: true,
    ownerEmail: normalizeEmail(rawEmail),
    passwordHash,
    sessionSecret,
    // Secure cookies by default. Only a local dev/test run may opt out explicitly.
    secureCookie: env[AUTH_ENV.allowInsecureCookie] !== "1",
  };
}
