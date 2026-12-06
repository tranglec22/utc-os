import type { NextRequest } from "next/server";
import { copyDeviceRelease } from "@/lib/data/release";
import { json, readJson, withOwnerDb } from "@/lib/server/api";

export async function POST(request: NextRequest) {
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    const body = (await readJson(request, 2_100_000)) as { items?: unknown };
    return json(await copyDeviceRelease(db, ws, owner, body?.items));
  });
}
