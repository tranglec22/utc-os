import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * A test-only release manifest with three SAMPLE rows. Fake titles, fake file paths, written to the system
 * temp folder at test time. It is not Cody's real manifest and is never committed.
 */
export const E2E_MANIFEST_DIR = path.join(tmpdir(), "mothership-e2e-release");
export const E2E_MANIFEST_PATH = path.join(E2E_MANIFEST_DIR, "uploads.json");
export const E2E_MANIFEST_TITLES = ["Manifest Sample Alpha (sample)", "Manifest Sample Beta (sample)", "Manifest Sample Gamma (sample)"];

export function ensureE2eManifest(): string {
  mkdirSync(E2E_MANIFEST_DIR, { recursive: true });
  const rows = E2E_MANIFEST_TITLES.map((title, i) => ({
    "track#": 901 + i,
    title,
    description: "Sample description",
    visibility: "private",
    "file path": `/sample/private/folder/manifest-sample-${i + 1}.mp4`,
    ready: i < 2,
  }));
  writeFileSync(E2E_MANIFEST_PATH, JSON.stringify(rows, null, 2));
  return E2E_MANIFEST_PATH;
}
