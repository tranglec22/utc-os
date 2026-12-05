import type { NextRequest } from "next/server";
import { seedCrew } from "@/lib/data/crew";
import { DataError } from "@/lib/data/errors";
import { json, withOwnerDb } from "@/lib/server/api";

/** Adds roster agents that are not in the database yet. Everyone starts offline. */
export async function POST(request: NextRequest) {
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    const text = await request.text();
    let body: { slugs?: unknown } = {};
    if (text) {
      try {
        body = (JSON.parse(text) as { slugs?: unknown }) ?? {};
      } catch {
        throw new DataError(400, "bad-json", "Body must be JSON.");
      }
    }
    return json(await seedCrew(db, ws, owner, body.slugs));
  });
}
