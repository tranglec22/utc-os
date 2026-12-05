import { NextResponse, type NextRequest } from "next/server";
import { readAuthConfig } from "@/lib/auth/config";
import { sessionCookieName } from "@/lib/auth/session";

/** POST-only sign out. Clears both cookie names and the HTTP cache, never local app data. */
export async function POST(request: NextRequest) {
  // Same-origin check against the Host the browser actually used (not Next's internal URL).
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (origin) {
    let originHost = "";
    try {
      originHost = new URL(origin).host;
    } catch {
      originHost = "";
    }
    if (!host || originHost !== host) {
      return NextResponse.json({ error: "cross-origin-logout-refused" }, { status: 403 });
    }
  }
  const config = readAuthConfig();
  // Relative Location keeps the redirect on the host the browser used.
  const response = new NextResponse(null, { status: 303, headers: { Location: "/login?signedOut=1" } });
  for (const secure of [true, false]) {
    response.cookies.set(sessionCookieName(secure), "", {
      httpOnly: true,
      secure: secure || (config.configured && config.secureCookie),
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }
  response.headers.set("Clear-Site-Data", '"cache"');
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export function GET() {
  return NextResponse.json({ error: "use-post" }, { status: 405, headers: { Allow: "POST" } });
}
