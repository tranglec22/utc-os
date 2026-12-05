import type { NextRequest } from "next/server";
import { exportBackup } from "@/lib/data/documents";
import { json, withOwnerDb } from "@/lib/server/api";

export async function GET(request: NextRequest) {
  return withOwnerDb(request, { write: false }, async ({ db, ws }) => json(await exportBackup(db, ws)));
}
