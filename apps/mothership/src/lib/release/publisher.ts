import type { ReleaseItem } from "./core.ts";

/**
 * The seam where a real YouTube uploader would plug in LATER. Today there is no uploader:
 * the only implementation says "not connected", and nothing in the app calls `upload`.
 *
 * Rules for a future adapter (see docs/mothership-v2/RELEASE-QUEUE.md):
 *   - server-only. OAuth tokens live on the server and never reach the browser or the repo;
 *   - it may only ever be handed items from a batch the owner approved, and it must re-check that;
 *   - it must report what really happened (uploaded, failed, quota), never a made-up success.
 */
export type PublisherStatus = { connected: false; reason: string } | { connected: true; account: string };

export type UploadResult = { ok: true; videoId: string } | { ok: false; reason: string };

export interface ReleasePublisher {
  readonly id: string;
  status(): PublisherStatus;
  /** Not called anywhere today. A real adapter would upload one approved item as private or unlisted. */
  upload(item: ReleaseItem): Promise<UploadResult>;
}

export const notConnectedPublisher: ReleasePublisher = {
  id: "youtube-not-connected",
  status: () => ({ connected: false, reason: "The YouTube Data API is not connected, so nothing will upload." }),
  upload: async () => ({ ok: false, reason: "YouTube is not connected. Nothing was uploaded." }),
};

/** The only publisher this build has. Setting environment variables does not change that. */
export function getPublisher(): ReleasePublisher {
  return notConnectedPublisher;
}
