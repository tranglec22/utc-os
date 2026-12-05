import type { NextRequest } from "next/server";
import { getDocument, isDocumentKey, putDocument, DataError } from "@/lib/data/documents";
import { json, readJson, withOwnerDb } from "@/lib/server/api";

type Params = { params: Promise<{ key: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const { key } = await params;
  return withOwnerDb(request, { write: false }, async ({ db, ws }) => {
    if (!isDocumentKey(key)) throw new DataError(404, "unknown-document", "That document name is not allowed.");
    const record = await getDocument(db, ws, key);
    return json({ document: record });
  });
}

export async function PUT(request: NextRequest, { params }: Params) {
  const { key } = await params;
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    const body = (await readJson(request)) as { value?: unknown; expectedVersion?: unknown; source?: unknown };
    if (!body || typeof body !== "object" || !("value" in body)) {
      throw new DataError(400, "value-required", "Send {value, expectedVersion?}.");
    }
    const expected = typeof body.expectedVersion === "number" ? body.expectedVersion : null;
    const source = body.source === "device-copy" ? "device-copy" : "app";
    const record = await putDocument(db, ws, owner, key, body.value, { expectedVersion: expected, source });
    return json({ document: record });
  });
}
