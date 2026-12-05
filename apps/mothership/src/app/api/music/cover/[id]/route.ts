import { readFileSync } from "node:fs";
import { NextResponse } from "next/server";
import { getOwnerSession } from "@/lib/auth/owner";
import { findCover, readMediaConfig } from "@/lib/music/library";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const deny = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** Owner-only cover art for a media-folder song. 404 when the song has no art, so the slot shows its placeholder. */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const owner = await getOwnerSession();
  if (!owner.signedIn) return deny(401, "owner-session-required");
  const { id } = await ctx.params;
  const cover = findCover(readMediaConfig(), id);
  if (!cover) return deny(404, "no-cover");
  const body = cover.kind === "file" ? readFileSync(cover.full) : Buffer.from(cover.data);
  return new Response(new Uint8Array(body), {
    headers: { "Content-Type": cover.type, "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" },
  });
}
