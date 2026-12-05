/**
 * Same-origin check for requests that change state. Compares the browser's Origin header
 * with the Host it actually used (not Next's internal URL). A request with no Origin header
 * (curl, server to server) is not a browser cross-site request; it still needs the session cookie.
 */
export function isSameOrigin(headers: { get(name: string): string | null }): boolean {
  const origin = headers.get("origin");
  if (!origin) return true;
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  let originHost = "";
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  return Boolean(host) && originHost === host;
}
