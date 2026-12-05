import { createReadStream, statSync } from "node:fs";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { getOwnerSession } from "@/lib/auth/owner";
import { AUDIO_TYPES, parseRange, readMediaConfig, relFromFileId, resolveInside } from "@/lib/music/library";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const deny = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** Owner-only song stream with Range support, so scrubbing and lock screen seeking work. */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const owner = await getOwnerSession();
  if (!owner.signedIn) return deny(401, "owner-session-required");
  const { id } = await ctx.params;
  const config = readMediaConfig();
  const rel = relFromFileId(id);
  if (!config.dir || !rel) return deny(404, "not-found");
  const found = resolveInside(config.dir, rel, AUDIO_TYPES);
  if (!found) return deny(404, "not-found");

  const size = statSync(found.full).size;
  const range = parseRange(request.headers.get("range"), size);
  const base = {
    "Content-Type": found.type,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
  if (range === "invalid") return new NextResponse(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${size}` } });
  const opts = range ? { start: range.start, end: range.end } : undefined;
  const length = range ? range.end - range.start + 1 : size;
  const stream = Readable.toWeb(createReadStream(found.full, opts)) as unknown as ReadableStream;
  return new Response(stream, {
    status: range ? 206 : 200,
    headers: {
      ...base,
      "Content-Length": String(length),
      ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${size}` } : {}),
    },
  });
}
