import { NextResponse, type NextRequest } from "next/server";
import { readAuthConfig } from "@/lib/auth/config";
import { decideAccess } from "@/lib/auth/gate";
import { sessionCookieName } from "@/lib/auth/session";

/**
 * Owner-only gate. Runs on the server before any route renders.
 * Locked by default: with no owner configured, only /login is reachable and it says so.
 */
export function proxy(request: NextRequest) {
  const config = readAuthConfig();
  const token = config.configured
    ? request.cookies.get(sessionCookieName(config.secureCookie))?.value
    : undefined;
  const decision = decideAccess({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    token,
    config,
  });

  if (decision.action === "allow") {
    const response = NextResponse.next();
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }
  if (decision.action === "unauthorized") {
    return NextResponse.json(
      { error: "owner-session-required" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  const response = NextResponse.redirect(new URL(decision.location, request.url), 303);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export const config = {
  matcher: [
    // Everything except build assets and the public, non-private files the login screen needs.
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|offline.html|icons/|reference/).*)",
  ],
};
