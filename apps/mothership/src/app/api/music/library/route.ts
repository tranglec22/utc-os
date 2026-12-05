import { NextResponse } from "next/server";
import { getOwnerSession } from "@/lib/auth/owner";
import { buildLibrary, readMediaConfig } from "@/lib/music/library";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Owner-only list of songs from the media folder and link list. Empty when nothing is configured. */
export async function GET() {
  const owner = await getOwnerSession();
  if (!owner.signedIn) return NextResponse.json({ error: "owner-session-required" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const info = buildLibrary(readMediaConfig());
  return NextResponse.json(info, { headers: { "Cache-Control": "private, no-store" } });
}
