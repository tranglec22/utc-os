import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  AUDIO_TYPES, IMAGE_TYPES, buildLibrary, cleanTitle, fileTrackId, findCover, parseManifest, parseRange, parseUrlList,
  readMediaConfig, relFromFileId, resolveInside, urlTrackId,
} from "./library.ts";

const root = mkdtempSync(path.join(tmpdir(), "mothership-music-test-"));
const media = path.join(root, "media");
const outside = path.join(root, "outside");
mkdirSync(path.join(media, "Album One"), { recursive: true });
mkdirSync(path.join(media, ".hidden"), { recursive: true });
mkdirSync(outside);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 9]);
writeFileSync(path.join(media, "02 - Second_Song.mp3"), "x");
writeFileSync(path.join(media, "01 - First Song.wav"), "x");
writeFileSync(path.join(media, "notes.txt"), "not audio");
writeFileSync(path.join(media, ".hidden", "secret.mp3"), "x");
writeFileSync(path.join(media, "Album One", "track.m4a"), "x");
writeFileSync(path.join(media, "Album One", "cover.jpg"), JPEG);
writeFileSync(path.join(outside, "leak.mp3"), "private");
symlinkSync(path.join(outside, "leak.mp3"), path.join(media, "link.mp3"));
symlinkSync(outside, path.join(media, "dirlink"));
after(() => rmSync(root, { recursive: true, force: true }));

test("nothing configured means an honest empty library", () => {
  const info = buildLibrary(readMediaConfig({}));
  assert.deepEqual(info.tracks, []);
  assert.equal(info.folder.configured, false);
  assert.equal(info.urls.configured, false);
});

test("media folder lists audio in natural order, skips hidden, non-audio and symlinks that leave the folder", () => {
  const info = buildLibrary(readMediaConfig({ MOTHERSHIP_MEDIA_DIR: media }));
  const titles = info.tracks.map((t) => t.title);
  assert.deepEqual(titles, ["First Song", "Second Song", "track"]);
  assert.equal(info.folder.readable, true);
  assert.equal(info.folder.count, 3);
  assert.ok(info.tracks.every((t) => t.origin === "folder" && t.src.startsWith("/api/music/file/")));
  assert.ok(!info.tracks.some((t) => t.title === "leak" || t.title === "secret"));
});

test("a picture next to the song becomes its cover art", () => {
  const info = buildLibrary(readMediaConfig({ MOTHERSHIP_MEDIA_DIR: media }));
  const withCover = info.tracks.find((t) => t.title === "track");
  assert.match(withCover!.coverSrc ?? "", /^\/api\/music\/cover\/f/);
  assert.equal(info.tracks.find((t) => t.title === "First Song")!.coverSrc, undefined);
  const found = findCover(readMediaConfig({ MOTHERSHIP_MEDIA_DIR: media }), withCover!.id);
  assert.equal(found?.kind, "file");
  assert.equal(findCover(readMediaConfig({ MOTHERSHIP_MEDIA_DIR: media }), info.tracks[0].id), null);
});

test("file ids round-trip and bad ids are refused", () => {
  const id = fileTrackId("Album One/track.m4a");
  assert.equal(relFromFileId(id), "Album One/track.m4a");
  for (const bad of ["", "x", "f", "f!!!", "fa b"]) assert.equal(relFromFileId(bad), null, bad);
});

test("resolveInside blocks traversal, absolute paths, hidden files, symlinks out, and wrong types", () => {
  assert.ok(resolveInside(media, "Album One/track.m4a", AUDIO_TYPES));
  assert.ok(resolveInside(media, "Album One/cover.jpg", IMAGE_TYPES));
  for (const bad of ["../outside/leak.mp3", "/etc/passwd", "link.mp3", "dirlink/leak.mp3", ".hidden/secret.mp3", "notes.txt", "Album One/../../outside/leak.mp3", "missing.mp3", "Album One", "a\u0000.mp3", "Album One//track.m4a"]) {
    assert.equal(resolveInside(media, bad, AUDIO_TYPES), null, bad);
  }
  assert.equal(resolveInside(media, "Album One/track.m4a", IMAGE_TYPES), null);
});

test("library.json sets titles, order and covers; unknown files are reported, not played", () => {
  const manifestPath = path.join(root, "library.json");
  writeFileSync(
    manifestPath,
    JSON.stringify({
      tracks: [
        { file: "02 - Second_Song.mp3", title: "Renamed Second", artist: "Lil Wiz-Nap", album: "Dojo", cover: "Album One/cover.jpg" },
        { file: "ghost.mp3", title: "Ghost" },
        { url: "https://cdn.example/song.mp3", title: "Remote", cover: "https://cdn.example/c.jpg" },
        { url: "javascript:alert(1)", title: "Bad" },
      ],
    }),
  );
  const info = buildLibrary(readMediaConfig({ MOTHERSHIP_MEDIA_DIR: media, MOTHERSHIP_MEDIA_MANIFEST: manifestPath }));
  assert.deepEqual(info.tracks.map((t) => t.title).slice(0, 2), ["Renamed Second", "Remote"]);
  assert.equal(info.tracks[0].artist, "Lil Wiz-Nap");
  assert.match(info.tracks[0].coverSrc ?? "", /^\/api\/music\/cover\//);
  assert.equal(info.tracks[1].src, "https://cdn.example/song.mp3");
  assert.equal(info.tracks[1].coverSrc, "https://cdn.example/c.jpg");
  assert.ok(info.warnings.some((w) => w.includes("ghost.mp3")));
  assert.ok(!info.tracks.some((t) => t.title === "Ghost" || t.title === "Bad"));
  // No duplicate of the song the manifest already listed.
  assert.equal(info.tracks.filter((t) => t.src.includes(fileTrackId("02 - Second_Song.mp3"))).length, 1);
  const cover = findCover(readMediaConfig({ MOTHERSHIP_MEDIA_DIR: media, MOTHERSHIP_MEDIA_MANIFEST: manifestPath }), info.tracks[0].id);
  assert.equal(cover?.kind, "file");
});

test("a missing or relative media folder gives a warning and no songs", () => {
  const missing = buildLibrary(readMediaConfig({ MOTHERSHIP_MEDIA_DIR: path.join(root, "nope") }));
  assert.equal(missing.tracks.length, 0);
  assert.equal(missing.folder.readable, false);
  assert.ok(missing.warnings.length > 0);
  const relative = readMediaConfig({ MOTHERSHIP_MEDIA_DIR: "songs" });
  assert.equal(relative.dir, undefined);
  assert.ok(relative.warnings.length > 0);
});

test("URL list accepts lines, commas and JSON, and skips non-https links", () => {
  const a = parseUrlList("https://a.example/1.mp3, https://b.example/2.mp3\nhttp://insecure.example/3.mp3\nftp://x/4.mp3");
  assert.deepEqual(a.entries.map((e) => e.url), ["https://a.example/1.mp3", "https://b.example/2.mp3"]);
  assert.equal(a.warnings.length, 2);
  const j = parseUrlList(JSON.stringify([{ url: "https://a.example/1.mp3", title: "One", artist: "Me" }, "https://b.example/2.mp3", 5]));
  assert.equal(j.entries.length, 2);
  assert.equal(j.entries[0].title, "One");
  assert.equal(parseUrlList("[broken").entries.length, 0);
  assert.equal(parseUrlList(undefined).entries.length, 0);
  const info = buildLibrary(readMediaConfig({ MOTHERSHIP_MEDIA_URLS: "https://a.example/Song_One.mp3" }));
  assert.equal(info.tracks[0].title, "Song One");
  assert.equal(info.tracks[0].id, urlTrackId("https://a.example/Song_One.mp3"));
  assert.equal(info.urls.count, 1);
});

test("range requests: whole file, from-to, open end, suffix, and unsatisfiable", () => {
  assert.equal(parseRange(null, 100), null);
  assert.deepEqual(parseRange("bytes=0-9", 100), { start: 0, end: 9 });
  assert.deepEqual(parseRange("bytes=90-", 100), { start: 90, end: 99 });
  assert.deepEqual(parseRange("bytes=-10", 100), { start: 90, end: 99 });
  assert.deepEqual(parseRange("bytes=50-5000", 100), { start: 50, end: 99 });
  assert.equal(parseRange("bytes=100-", 100), "invalid");
  assert.equal(parseRange("bytes=20-10", 100), "invalid");
  assert.equal(parseRange("bytes=-", 100), "invalid");
  assert.equal(parseRange("bytes=0-1,5-9", 100), null);
  assert.equal(parseRange("items=0-1", 100), null);
});

test("manifest parser accepts a list or a tracks object and reports bad JSON", () => {
  assert.equal(parseManifest('[{"file":"a.mp3"}]').tracks.length, 1);
  assert.equal(parseManifest('{"tracks":[{"url":"https://x/a.mp3"},{"title":"no source"}]}').tracks.length, 1);
  assert.ok(parseManifest("{oops").warning);
  assert.ok(parseManifest('{"nope":1}').warning);
});

test("cleanTitle drops track numbers and underscores", () => {
  assert.equal(cleanTitle("07 - My_Song.mp3"), "My Song");
  assert.equal(cleanTitle("1984.mp3"), "1984");
});
