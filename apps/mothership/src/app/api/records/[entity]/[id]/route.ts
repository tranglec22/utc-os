import type { NextRequest } from "next/server";
import { DataError } from "@/lib/data/documents";
import { isEntity } from "@/lib/data/entities";
import { deleteRecord, updateRecord } from "@/lib/data/records";
import { json, readJson, withOwnerDb } from "@/lib/server/api";

type Params = { params: Promise<{ entity: string; id: string }> };

export async function PATCH(request: NextRequest, { params }: Params) {
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    const { entity, id } = await params;
    if (!isEntity(entity)) throw new DataError(404, "unknown-room-data", "No such data set.");
    const body = (await readJson(request)) as { changes?: unknown; expectedRev?: unknown };
    return json({ item: await updateRecord(db, ws, owner, entity, id, body?.changes, body?.expectedRev) });
  });
}

export async function DELETE(request: NextRequest, { params }: Params) {
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    const { entity, id } = await params;
    if (!isEntity(entity)) throw new DataError(404, "unknown-room-data", "No such data set.");
    await deleteRecord(db, ws, owner, entity, id);
    return json({ deleted: true });
  });
}
