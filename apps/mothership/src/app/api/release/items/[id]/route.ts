import type { NextRequest } from "next/server";
import { deleteItem, updateItem } from "@/lib/data/release";
import { json, readJson, withOwnerDb } from "@/lib/server/api";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    const { id } = await params;
    const body = (await readJson(request)) as { changes?: unknown; expectedRev?: unknown };
    return json(await updateItem(db, ws, owner, id, body?.changes, body?.expectedRev));
  });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    const { id } = await params;
    return json(await deleteItem(db, ws, owner, id));
  });
}
