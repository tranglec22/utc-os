import { NextResponse, type NextRequest } from "next/server";
import { getOwnerSession } from "../auth/owner.ts";
import { isSameOrigin } from "../auth/origin.ts";
import { DataError } from "../data/documents.ts";
import { DEFAULT_WORKSPACE_ID, type Runner } from "../data/tx.ts";
import { getDb } from "./db.ts";

const headers = { "Cache-Control": "no-store" };

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers });
}

export type Context = { owner: string; ws: string; db: Runner };

/**
 * Wraps an API handler: owner session required (second check after proxy.ts), same-origin for
 * writes, database must really be connected, and errors come back honestly.
 */
export async function withOwnerDb(
  request: NextRequest,
  options: { write: boolean },
  handler: (ctx: Context) => Promise<Response>,
): Promise<Response> {
  const session = await getOwnerSession();
  if (!session.signedIn) return json({ error: "owner-session-required" }, 401);
  if (options.write && !isSameOrigin(request.headers)) return json({ error: "cross-origin-refused" }, 403);
  const status = await getDb();
  if (!status.connected) {
    return json({ error: "database-not-connected", reason: status.reason }, 503);
  }
  try {
    return await handler({ owner: session.ownerEmail, ws: DEFAULT_WORKSPACE_ID, db: status.db });
  } catch (error) {
    if (error instanceof DataError) return json({ error: error.code, message: error.message }, error.status);
    console.error("api error", (error as Error).message);
    return json({ error: "server-error", message: "The database request failed." }, 500);
  }
}

export async function readJson(request: NextRequest, maxBytes = 1024 * 1024): Promise<unknown> {
  const text = await request.text();
  if (Buffer.byteLength(text) > maxBytes) throw new DataError(413, "too-large", "Request is too large.");
  try {
    return JSON.parse(text);
  } catch {
    throw new DataError(400, "bad-json", "Body must be JSON.");
  }
}
