import { test } from "node:test";
import assert from "node:assert/strict";
import { driveFileId, parseTrackLink } from "./links.ts";

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";

test("direct https audio links are accepted and titled from the file name", () => {
  const r = parseTrackLink("https://example.com/music/My_Song%20One.mp3?x=1");
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.kind, "audio");
    assert.equal(r.title, "My Song One");
  }
});

test("Google Drive file links become a stream address; folder links are refused", () => {
  const r = parseTrackLink(`https://drive.google.com/file/d/${ID}/view?usp=sharing`);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.kind, "drive");
    assert.match(r.url, new RegExp(`id=${ID}&export=download$`));
  }
  assert.equal(driveFileId(`https://drive.google.com/open?id=${ID}`), ID);
  const folder = parseTrackLink(`https://drive.google.com/drive/folders/${ID}`);
  assert.equal(folder.ok, false);
});

test("unsafe or non-audio links are refused with a reason", () => {
  for (const bad of ["", "not a url", "http://example.com/a.mp3", "javascript:alert(1)", "https://example.com/page.html", "file:///etc/passwd"]) {
    const r = parseTrackLink(bad);
    assert.equal(r.ok, false, bad);
    if (!r.ok) assert.ok(r.reason.length > 5);
  }
  assert.equal(parseTrackLink("http://localhost:8080/a.mp3").ok, true);
});
