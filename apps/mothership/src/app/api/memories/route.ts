import type { NextRequest } from "next/server";
import { createMemory, listMemories } from "@/lib/data/memories";
import { json, readJson, withOwnerDb } from "@/lib/server/api";

export async function GET(request: NextRequest) {
  return withOwnerDb(request, { write: false }, async ({ db, ws }) => json({ memories: await listMemories(db, ws) }));
}

export async function POST(request: NextRequest) {
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    const body = (await readJson(request)) as { title?: unknown; detail?: unknown };
    return json({ memory: await createMemory(db, ws, owner, body ?? {}) }, 201);
  });
}
