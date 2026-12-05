"use client";

import { useState } from "react";

/**
 * Cover art slot. Shows the real cover when the song has one, and a gold sigil on obsidian when it does not.
 * Nothing is faked: the sigil is a placeholder and says so to screen readers.
 */
export function CoverArt({ src, title, className = "" }: { src?: string; title?: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const show = src && failed !== src;
  return (
    <span className={`cover-slot ${className}`} data-has-cover={show ? "true" : "false"}>
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={title ? `Cover art for ${title}` : "Cover art"} onError={() => setFailed(src)} draggable={false} />
      ) : (
        <span className="cover-sigil" role="img" aria-label="No cover art for this song yet">
          <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
            <circle cx="32" cy="32" r="26" />
            <circle cx="32" cy="32" r="18" />
            <path d="M32 12l4.5 14.5L52 32l-15.5 5.5L32 52l-4.5-14.5L12 32l15.5-5.5z" />
            <circle cx="32" cy="32" r="3" className="dot" />
          </svg>
        </span>
      )}
    </span>
  );
}
