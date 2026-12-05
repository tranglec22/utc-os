import type { NextRequest } from "next/server";
import { DataError } from "@/lib/data/documents";
import { isEntity } from "@/lib/data/entities";
import { copyDeviceRecords } from "@/lib/data/records";
import { json, readJson, withOwnerDb } from "@/lib/server/api";

export async function POST(request: NextRequest, { params }: { params: Promise<{ entity: string }> }) {
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    const { entity } = await params;
    if (!isEntity(entity)) throw new DataError(404, "unknown-room-data", "No such data set.");
    const body = (await readJson(request, 2 * 1024 * 1024)) as { items?: unknown };
    return json(await copyDeviceRecords(db, ws, owner, entity, body?.items));
  });
}
