import type { NextRequest } from "next/server";
import { copyDeviceCrew } from "@/lib/data/crew";
import { json, readJson, withOwnerDb } from "@/lib/server/api";

export async function POST(request: NextRequest) {
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    const body = (await readJson(request)) as { items?: unknown };
    return json(await copyDeviceCrew(db, ws, owner, body?.items));
  });
}
