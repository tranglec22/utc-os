import type { NextRequest } from "next/server";
import { getRelease } from "@/lib/data/release";
import { json, withOwnerDb } from "@/lib/server/api";

export async function GET(request: NextRequest) {
  return withOwnerDb(request, { write: false }, async ({ db, ws }) => json(await getRelease(db, ws)));
}
