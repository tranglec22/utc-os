import type { NextRequest } from "next/server";
import { importRelease } from "@/lib/data/release";
import { readJson, json, withOwnerDb } from "@/lib/server/api";
import { readManifestText } from "@/lib/server/manifest";

/** Pasted JSON or CSV, or `{ "source": "manifest" }` to read the private file the server was pointed at. */
export async function POST(request: NextRequest) {
  return withOwnerDb(request, { write: true }, async ({ db, ws, owner }) => {
    const body = (await readJson(request, 2_100_000)) as { text?: unknown; source?: unknown; template?: unknown };
    if (body?.source === "manifest") {
      return json(await importRelease(db, ws, owner, await readManifestText(), body.template, "manifest"));
    }
    return json(await importRelease(db, ws, owner, body?.text, body?.template, "paste"));
  });
}
