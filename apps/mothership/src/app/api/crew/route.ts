import type { NextRequest } from "next/server";
import { listCrew } from "@/lib/data/crew";
import { json, withOwnerDb } from "@/lib/server/api";

export async function GET(request: NextRequest) {
  return withOwnerDb(request, { write: false }, async ({ db, ws }) => json({ items: await listCrew(db, ws) }));
}
