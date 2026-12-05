import { NextResponse, type NextRequest } from "next/server";
import { readAuthConfig } from "@/lib/auth/config";
import { isSameOrigin } from "@/lib/auth/origin";
import { sessionCookieName } from "@/lib/auth/session";

/** POST-only sign out. Clears both cookie names and the HTTP cache, never local app data. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request.headers)) {
    return NextResponse.json({ error: "cross-origin-logout-refused" }, { status: 403 });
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
