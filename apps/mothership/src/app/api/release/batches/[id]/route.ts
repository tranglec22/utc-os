import type { NextRequest } from "next/server";
import { decideBatch } from "@/lib/data/release";
import { json, readJson, withOwnerDb } from "@/lib/server/api";

/** The owner's decision on a batch: approved or rejected, once. It records the decision and nothing else. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    const { id } = await params;
    const body = (await readJson(request)) as { decision?: unknown; expectedRev?: unknown };
    return json(await decideBatch(db, ws, owner, id, body?.decision, body?.expectedRev));
  });
}
