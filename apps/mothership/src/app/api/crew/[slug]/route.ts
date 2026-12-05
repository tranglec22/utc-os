import type { NextRequest } from "next/server";
import { updateCrew } from "@/lib/data/crew";
import { json, readJson, withOwnerDb } from "@/lib/server/api";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    const { slug } = await params;
    const body = (await readJson(request)) as { changes?: unknown; expectedRev?: unknown };
    return json({ item: await updateCrew(db, ws, owner, slug, body?.changes, body?.expectedRev) });
  });
}
