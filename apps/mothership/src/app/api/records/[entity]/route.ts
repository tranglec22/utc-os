import type { NextRequest } from "next/server";
import { DataError } from "@/lib/data/documents";
import { isEntity } from "@/lib/data/entities";
import { createRecord, listRecords } from "@/lib/data/records";
import { json, readJson, withOwnerDb } from "@/lib/server/api";

type Params = { params: Promise<{ entity: string }> };

async function entityOf(params: Params["params"]) {
  const { entity } = await params;
  if (!isEntity(entity)) throw new DataError(404, "unknown-room-data", "No such data set.");
  return entity;
}

export async function GET(request: NextRequest, { params }: Params) {
  return withOwnerDb(request, { write: false }, async ({ db, ws }) => {
    const entity = await entityOf(params);
    return json({ items: await listRecords(db, ws, entity) });
  });
}

export async function POST(request: NextRequest, { params }: Params) {
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    const entity = await entityOf(params);
    return json({ item: await createRecord(db, ws, owner, entity, await readJson(request)) }, 201);
  });
}
