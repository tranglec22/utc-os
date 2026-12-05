import type { AuthConfig } from "./config.ts";
import { verifySessionToken } from "./session.ts";

/**
 * Pure access decision used by src/proxy.ts. Default is deny: every path except the
 * login page and the logout endpoint needs a valid owner session. When owner login is
 * not configured, nobody gets in (there is no fake "logged in" state).
 */

export type GateDecision =
  | { action: "allow" }
  | { action: "redirect"; location: string }
  | { action: "unauthorized" };

export const LOGIN_PATH = "/login";
export const LOGOUT_PATH = "/logout";

export function safeNextPath(raw: unknown): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 512) return "/";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f\\]/.test(raw)) return "/";
  try {
    const url = new URL(raw, "http://mothership.invalid");
    if (url.origin !== "http://mothership.invalid") return "/";
    if (url.pathname === LOGIN_PATH || url.pathname === LOGOUT_PATH) return "/";
    return `${url.pathname}${url.search}`;
  } catch {
    return "/";
  }
}

export function hasValidSession(token: string | undefined, config: AuthConfig, nowSeconds?: number): boolean {
  if (!config.configured) return false;
  return verifySessionToken(token, {
    ownerEmail: config.ownerEmail,
    secret: config.sessionSecret,
    nowSeconds,
  }).ok;
}

export function decideAccess(input: {
  pathname: string;
  search?: string;
  token: string | undefined;
  config: AuthConfig;
  nowSeconds?: number;
}): GateDecision {
  const { pathname, search = "", token, config, nowSeconds } = input;
  const signedIn = hasValidSession(token, config, nowSeconds);

  if (pathname === LOGOUT_PATH) return { action: "allow" };

  if (pathname === LOGIN_PATH) {
    return signedIn ? { action: "redirect", location: "/" } : { action: "allow" };
  }

  if (signedIn) return { action: "allow" };

  if (pathname === "/api" || pathname.startsWith("/api/")) return { action: "unauthorized" };

  const next = safeNextPath(`${pathname}${search}`);
  const location = next === "/" ? LOGIN_PATH : `${LOGIN_PATH}?next=${encodeURIComponent(next)}`;
  return { action: "redirect", location };
}
