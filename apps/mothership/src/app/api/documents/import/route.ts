import type { NextRequest } from "next/server";
import { importBackup } from "@/lib/data/documents";
import { json, readJson, withOwnerDb } from "@/lib/server/api";

export async function POST(request: NextRequest) {
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    const payload = await readJson(request, 4 * 1024 * 1024);
    return json(await importBackup(db, ws, owner, payload));
  });
}
