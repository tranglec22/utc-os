import type { NextRequest } from "next/server";
import { getPublisher } from "@/lib/release/publisher";
import { manifestConfigured } from "@/lib/server/manifest";
import { json, withOwnerDb } from "@/lib/server/api";

/** Says plainly what is and isn't connected. The manifest path is never returned, only whether one is set. */
export async function GET(request: NextRequest) {
  return withOwnerDb(request, { write: false }, async () => {
    const youtube = getPublisher().status();
    return json({
      youtube: youtube.connected ? { connected: true } : { connected: false, reason: youtube.reason },
      otherPlatforms: { tiktok: "not connected", instagramReels: "not connected" },
      manifestConfigured: manifestConfigured(),
    });
  });
}
