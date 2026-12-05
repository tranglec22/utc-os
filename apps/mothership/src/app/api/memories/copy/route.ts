import type { NextRequest } from "next/server";
import { copyDeviceMemories } from "@/lib/data/memories";
import { json, readJson, withOwnerDb } from "@/lib/server/api";

export async function POST(request: NextRequest) {
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    const body = (await readJson(request, 2 * 1024 * 1024)) as { items?: unknown };
    return json(await copyDeviceMemories(db, ws, owner, body?.items));
  });
}
