import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { readAuthConfig } from "./config.ts";
import { sessionCookieName, verifySessionToken, type SessionPayload } from "./session.ts";

/**
 * Server-side owner check for layouts, pages, and server actions.
 * Proxy already redirects unauthenticated requests; this is the second line of defense.
 */
export async function getOwnerSession(): Promise<
  { signedIn: true; ownerEmail: string; session: SessionPayload } | { signedIn: false; configured: boolean }
> {
  // Read cookies first so this always renders per request and is never prerendered at build time.
  const store = await cookies();
  const config = readAuthConfig();
  if (!config.configured) return { signedIn: false, configured: false };
  const token = store.get(sessionCookieName(config.secureCookie))?.value;
  const result = verifySessionToken(token, { ownerEmail: config.ownerEmail, secret: config.sessionSecret });
  if (!result.ok) return { signedIn: false, configured: true };
  return { signedIn: true, ownerEmail: config.ownerEmail, session: result.payload };
}

export async function requireOwner() {
  const state = await getOwnerSession();
  if (!state.signedIn) redirect("/login");
  return state;
}
