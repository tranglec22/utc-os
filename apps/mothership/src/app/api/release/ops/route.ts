import type { NextRequest } from "next/server";
import { runOp } from "@/lib/data/release";
import { json, readJson, withOwnerDb } from "@/lib/server/api";

export async function POST(request: NextRequest) {
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => json(await runOp(db, ws, owner, await readJson(request))));
}
