import { NextResponse } from "next/server";
import { getOwnerSession } from "@/lib/auth/owner";
import { getDb } from "@/lib/server/db";

/** Tells the rooms honestly where saves will go. Owner only. Never includes paths or secrets. */
export async function GET() {
  const session = await getOwnerSession();
  const headers = { "Cache-Control": "no-store" };
  if (!session.signedIn) return NextResponse.json({ error: "owner-session-required" }, { status: 401, headers });
  const status = await getDb();
  if (!status.connected) {
    return NextResponse.json(
      { mode: "device", connected: false, configured: status.configured, reason: status.reason },
      { headers },
    );
  }
  return NextResponse.json(
    {
      mode: "database",
      connected: true,
      kind: status.kind,
      migrations: status.migrations,
      detail:
        status.kind === "pglite-memory"
          ? "Temporary local database. It is erased when the server stops."
          : "Local development database on this server.",
    },
    { headers },
  );
}
