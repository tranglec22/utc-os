import { readFile, stat } from "node:fs/promises";
import { DataError } from "../data/errors.ts";

/**
 * The private release manifest (uploads.json). Its location comes from MOTHERSHIP_RELEASE_MANIFEST and
 * stays on the server: the path is never sent to the browser and never put in an error message.
 */
const MAX_BYTES = 2_000_000;

export function manifestConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.MOTHERSHIP_RELEASE_MANIFEST?.trim());
}

export async function readManifestText(env: Record<string, string | undefined> = process.env): Promise<string> {
  const path = env.MOTHERSHIP_RELEASE_MANIFEST?.trim();
  if (!path) {
    throw new DataError(404, "manifest-not-configured", "No release manifest is set on the server. Paste a list instead.");
  }
  try {
    const info = await stat(/* turbopackIgnore: true */ path);
    if (!info.isFile() || info.size > MAX_BYTES) throw new Error("unusable");
    return await readFile(/* turbopackIgnore: true */ path, "utf8");
  } catch {
    throw new DataError(404, "manifest-unreadable", "The server could not read the release manifest file.");
  }
}
