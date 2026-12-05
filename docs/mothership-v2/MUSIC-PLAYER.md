# Music player (Lil Wiz-Nap deck + mini player)

Status: built on `experimental/mothership-v2-music`. Not deployed. Not merged. Owner-only (it sits behind the same login as every other room).

## What it is

- **Music deck** at `/rooms/music` (also `/rooms/jukebox`): cover art slot, title / artist / album, play-pause, previous / next, scrubber, shuffle, repeat, volume (wider screens), queue (reorder / remove / clear), library, and an "Add songs" panel.
- **Mini player** in the owner layout above every room. It is mounted once, so moving between rooms never restarts the song. Previous / play-pause / next, a progress hairline, and a tap on the title opens the deck.
- **Lock screen controls** (Media Session): title, artist, album, cover, play, pause, previous, next, seek, and position.
- **No music is built in.** The repo is public, so it holds no songs, covers, or private images. With nothing set up the player says "No music loaded yet".

## Where songs come from

1. **Songs picked on the phone** (works with nothing else set up). Tap *Add songs → Choose songs*. On Android the picker also lists Google Drive. The files are kept in this browser (IndexedDB) and are never uploaded. MP3 title / artist / album / cover are read from the file's tags.
2. **A media folder** on the machine that runs the app: set `MOTHERSHIP_MEDIA_DIR` (full path). Subfolders (3 deep) are scanned for `.mp3 .m4a .aac .wav .flac .ogg .opus`. Songs stream to the owner through `/api/music/file/<id>` with seeking support. Hidden files, anything outside the folder, and symlinks that leave it are refused.
3. **A link list**: set `MOTHERSHIP_MEDIA_URLS` (https links to song files; lines, commas, or a JSON list).
4. **One link at a time** typed into *Add songs → From a link* (a direct https song link, or a Google Drive file link: best effort, Google can refuse).

Cover art, in order: `cover` in `library.json` → a picture next to the song (`<song>.jpg`, `cover.jpg`, `folder.png`…) → the picture inside the MP3. No cover shows a gold sigil placeholder.

Optional `library.json` in the media folder (or `MOTHERSHIP_MEDIA_MANIFEST`) sets order, titles and covers:

```json
{ "tracks": [
  { "file": "Album/01 Intro.mp3", "title": "Intro", "artist": "Lil Wiz-Nap", "album": "Inside the Dojo", "cover": "Album/cover.jpg" },
  { "url": "https://example.com/other.mp3", "title": "Remote song" }
] }
```

## Security

- `/api/music/*` is gated twice: the proxy answers 401 without an owner session, and each route checks the session again.
- Only audio and image extensions are served; ids are decoded and re-resolved inside the media folder on every request.
- Responses are `private, no-store`. Nothing is cached by the service worker (API calls are not static assets).
- No keys in the browser. No third-party calls from the server. Links the owner adds are played directly by the browser.

## Code map

- `src/lib/music/queue.ts` pure next / previous / shuffle / repeat / queue editing (tested).
- `src/lib/music/library.ts` media folder, link list, manifest, safe paths, range parsing (tested).
- `src/lib/music/id3.ts` title / artist / album / cover reader (tested). `media-session.ts`, `links.ts`, `time.ts` (tested).
- `src/components/player/` provider (one `<audio>`), mini player, deck, scrubber, cover slot.
- `src/app/api/music/` `library`, `file/[id]`, `cover/[id]`.
- `tests/music.spec.ts` browser tests (generates synthetic tones in the temp folder; nothing committed).

## From PR #18 (reused ideas, no code merged)

The static-site player in PR #18 (`assets/player.js`) was read, not merged. Kept: a library saved in IndexedDB with in-memory fallback, picking files from the device (which lists Drive on Android), Google Drive share-link parsing, Media Session, auto-advance. Dropped: its embedded Drive fallback. New: the media folder / link list, owner-only streaming with Range, tags + covers, the queue, shuffle / repeat, and the persistent mini player.

## Not verified

- Real lock screen / notification buttons on a physical phone (tested with the browser's handlers only).
- Playback on the actual Fold hardware, and with Cody's real songs and formats (tests use WAV tones).
- Google Drive link streaming against Google's live servers.
- Background play with the screen off (depends on the phone and browser).
- Behavior on any hosted deployment (none exists).
