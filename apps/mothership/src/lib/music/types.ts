/** Where a song came from. Nothing is built in: every track comes from one of these. */
export type TrackOrigin = "folder" | "url" | "device" | "link";

export type Track = {
  /** Stable id. folder: "f" + base64url(path), url: "u" + hash, device/link: "d" / "l" + random. */
  id: string;
  title: string;
  artist?: string;
  album?: string;
  /** Address the <audio> element loads. For device files this is a temporary blob address. */
  src: string;
  /** Cover art address, when one exists. Empty means the cover slot shows the placeholder sigil. */
  coverSrc?: string;
  origin: TrackOrigin;
};

export type Repeat = "off" | "all" | "one";
