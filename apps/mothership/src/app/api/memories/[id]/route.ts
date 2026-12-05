import type { NextRequest } from "next/server";
import { archiveMemory } from "@/lib/data/memories";
import { json, withOwnerDb } from "@/lib/server/api";

/** DELETE archives (hides) the memory; nothing is erased, and the archive is audited. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    await archiveMemory(db, ws, owner, id);
    return json({ archived: true });
  });
}
