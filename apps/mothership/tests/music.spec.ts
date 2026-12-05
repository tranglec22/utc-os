import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { signIn, LOCKED_BASE } from "./helpers";
import { E2E_MEDIA_DIR, tonePath } from "./e2e-media";

const BASE = "http://127.0.0.1:3100"; // owner login + synthetic test tones in a temp folder
const EMPTY_BASE = "http://127.0.0.1:3102"; // owner login, no media configured
const outDir = process.env.SCREEN_DIR ?? "/workspace/utc-os-v2-notes/screens/v2";
const SIZES = [
  ["375x800", 375, 800],
  ["344x882", 344, 882],
  ["768x900", 768, 900],
] as const;

test.beforeAll(() => mkdirSync(outDir, { recursive: true }));

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}
const audio = (page: Page) => page.locator("audio[data-testid=player-audio]");
const audioTime = (page: Page) => audio(page).evaluate((a: HTMLAudioElement) => a.currentTime);
const mini = (page: Page) => page.locator(".mini-player");

/** Records lock screen handlers so the test can press the same buttons a lock screen would. */
async function spyMediaSession(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __ms: Record<string, (d?: unknown) => void> };
    w.__ms = {};
    const ms = navigator.mediaSession;
    const orig = ms.setActionHandler.bind(ms);
    ms.setActionHandler = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      if (handler) w.__ms[action] = handler as (d?: unknown) => void;
      else delete w.__ms[action];
      orig(action, handler);
    };
  });
}

async function noOverflow(page: Page, label: string) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over, `${label}: no sideways scrolling on the page`).toBeLessThanOrEqual(0);
  const inner = await page.evaluate(() => {
    const el = document.querySelector(".room-stage");
    return el ? el.scrollWidth - el.clientWidth : 0;
  });
  expect(inner, `${label}: no sideways scrolling in the room`).toBeLessThanOrEqual(0);
}

test.describe("music API is owner-only", () => {
  test("no session means 401 everywhere, including the locked server", async ({ request }) => {
    for (const base of [BASE, LOCKED_BASE, EMPTY_BASE]) {
      for (const p of ["/api/music/library", "/api/music/file/fabc", "/api/music/cover/fabc"]) {
        const res = await request.get(`${base}${p}`, { maxRedirects: 0 });
        expect(res.status(), `${base}${p}`).toBe(401);
      }
    }
  });

  test("signed in: library lists the folder, streams with ranges, refuses bad ids", async ({ page }) => {
    await signIn(page, `${BASE}/`);
    const lib = await page.request.get(`${BASE}/api/music/library`);
    expect(lib.status()).toBe(200);
    const info = await lib.json();
    expect(info.tracks.map((t: { title: string }) => t.title)).toEqual(["Test Tone A (440 Hz)", "Test Tone B (554 Hz)", "Test Tone C (659 Hz)"]);
    expect(info.folder).toMatchObject({ configured: true, readable: true, count: 3 });
    expect(JSON.stringify(info)).not.toContain(E2E_MEDIA_DIR); // never reveals server paths
    expect(info.tracks[0].coverSrc).toMatch(/^\/api\/music\/cover\//);
    expect(info.tracks[1].coverSrc).toBeUndefined();

    const first = info.tracks[0];
    const whole = await page.request.get(`${BASE}${first.src}`);
    expect(whole.status()).toBe(200);
    expect(whole.headers()["accept-ranges"]).toBe("bytes");
    expect(whole.headers()["content-type"]).toBe("audio/wav");
    const size = readFileSync(tonePath(0)).length;
    expect((await whole.body()).length).toBe(size);

    const part = await page.request.get(`${BASE}${first.src}`, { headers: { Range: "bytes=100-199" } });
    expect(part.status()).toBe(206);
    expect(part.headers()["content-range"]).toBe(`bytes 100-199/${size}`);
    expect((await part.body()).length).toBe(100);
    expect((await part.body()).equals(readFileSync(tonePath(0)).subarray(100, 200))).toBe(true);

    const bad = await page.request.get(`${BASE}${first.src}`, { headers: { Range: `bytes=${size + 5}-` } });
    expect(bad.status()).toBe(416);

    const traversal = Buffer.from("../../etc/passwd").toString("base64url");
    for (const id of [`f${traversal}`, "fnotreal", "x", `f${Buffer.from("notes.txt").toString("base64url")}`]) {
      const res = await page.request.get(`${BASE}/api/music/file/${id}`);
      expect(res.status(), id).toBe(404);
    }
    const cover = await page.request.get(`${BASE}${first.coverSrc}`);
    expect(cover.status()).toBe(200);
    expect(cover.headers()["content-type"]).toBe("image/png");
    expect((await page.request.get(`${BASE}/api/music/cover/${info.tracks[1].id}`)).status()).toBe(404);
  });

  test("signed in with nothing configured: empty library, not fake songs", async ({ page }) => {
    await signIn(page, `${EMPTY_BASE}/`);
    const info = await (await page.request.get(`${EMPTY_BASE}/api/music/library`)).json();
    expect(info.tracks).toEqual([]);
    expect(info.folder.configured).toBe(false);
  });
});

test.describe("player with a media folder", () => {
  test.use({ baseURL: BASE });

  test("plays, scrubs, skips, queues, follows you between rooms, and drives the lock screen", async ({ page }) => {
    await spyMediaSession(page);
    await page.setViewportSize({ width: 375, height: 800 });
    await signIn(page, "/rooms/music");
    await expect(page.getByTestId("music-deck")).toBeVisible();
    await expect(mini(page)).toHaveAttribute("data-state", "empty");
    await page.getByRole("tab", { name: /Library/ }).click();
    await expect(page.getByTestId("library-list").locator("li")).toHaveCount(3);

    // Play all
    await page.getByTestId("play-all").click();
    await expect(mini(page)).toHaveAttribute("data-state", "playing");
    await expect(page.getByTestId("deck-title")).toHaveText("Test Tone A (440 Hz)");
    await expect.poll(() => audioTime(page), { timeout: 8000 }).toBeGreaterThan(0.8);
    await expect(page.getByTestId("time-total")).toHaveText("0:40");
    const instance = await mini(page).getAttribute("data-player-instance");

    // Cover slot shows the real picture for Tone A and the placeholder for Tone B
    await expect(page.locator(".cover-large img")).toBeVisible();

    // Lock screen: metadata + controls
    const meta = await page.evaluate(() => {
      const m = navigator.mediaSession.metadata;
      return m ? { title: m.title, artist: m.artist, album: m.album, art: m.artwork.length, state: navigator.mediaSession.playbackState } : null;
    });
    expect(meta).toMatchObject({ title: "Test Tone A (440 Hz)", artist: "Test signal, not music", album: "Player test tones", art: 1, state: "playing" });
    const handlers = await page.evaluate(() => Object.keys((window as unknown as { __ms: object }).__ms).sort());
    expect(handlers).toEqual(expect.arrayContaining(["nexttrack", "pause", "play", "previoustrack", "seekbackward", "seekforward", "seekto"]));
    await page.evaluate(() => (window as unknown as { __ms: Record<string, () => void> }).__ms.pause());
    await expect(mini(page)).toHaveAttribute("data-state", "paused");
    expect(await page.evaluate(() => navigator.mediaSession.playbackState)).toBe("paused");
    await page.evaluate(() => (window as unknown as { __ms: Record<string, () => void> }).__ms.play());
    await expect(mini(page)).toHaveAttribute("data-state", "playing");
    await page.evaluate(() => (window as unknown as { __ms: Record<string, (d: unknown) => void> }).__ms.seekto({ action: "seekto", seekTime: 20 }));
    await expect.poll(() => audioTime(page)).toBeGreaterThan(19.5);
    await page.evaluate(() => (window as unknown as { __ms: Record<string, () => void> }).__ms.nexttrack());
    await expect(page.getByTestId("deck-title")).toHaveText("Test Tone B (554 Hz)");
    const meta2 = await page.evaluate(() => navigator.mediaSession.metadata?.title);
    expect(meta2).toBe("Test Tone B (554 Hz)");
    await expect(page.locator(".cover-large .cover-sigil")).toBeVisible();

    // Scrubber
    const scrub = page.getByRole("slider", { name: "Seek within the song" });
    await scrub.fill("12");
    await expect.poll(() => audioTime(page)).toBeGreaterThan(11.5);
    await expect(scrub).toHaveAttribute("aria-valuetext", /12 seconds of 30 seconds|1[23] seconds of 30 seconds/);
    await scrub.focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => audioTime(page)).toBeGreaterThan(12);

    // Previous after 3s restarts the song; at the start it goes back
    await page.getByRole("button", { name: "Previous song" }).first().click();
    await expect.poll(() => audioTime(page)).toBeLessThan(2);
    await expect(page.getByTestId("deck-title")).toHaveText("Test Tone B (554 Hz)");
    await page.waitForTimeout(100);
    await page.evaluate(() => ((document.querySelector("audio") as HTMLAudioElement).currentTime = 0.5));
    await page.getByRole("button", { name: "Previous song" }).first().click();
    await expect(page.getByTestId("deck-title")).toHaveText("Test Tone A (440 Hz)");

    // Mini player stays put and keeps playing while moving between rooms
    await expect(mini(page)).toHaveAttribute("data-state", "playing");
    const before = await audioTime(page);
    await page.getByRole("link", { name: /Crew/ }).first().click();
    await expect(page).toHaveURL(/\/rooms\/bot-city/);
    await page.getByRole("link", { name: /Command/ }).first().click();
    await expect(page).toHaveURL(/\/$/);
    await expect(mini(page)).toHaveAttribute("data-player-instance", instance!);
    await expect(mini(page)).toHaveAttribute("data-state", "playing");
    expect(await audioTime(page)).toBeGreaterThanOrEqual(before);
    const box = await mini(page).boundingBox();
    expect(box && box.y + box.height <= 800 && box.height >= 50).toBeTruthy();

    // Mini player controls work from another room
    await mini(page).getByRole("button", { name: "Pause" }).click();
    await expect(mini(page)).toHaveAttribute("data-state", "paused");
    await mini(page).getByRole("button", { name: "Next song" }).click(); // Next from a pause starts the next song
    await expect(page.getByTestId("mini-title")).toHaveText("Test Tone B (554 Hz)");
    await expect(mini(page)).toHaveAttribute("data-state", "playing");
    await mini(page).getByRole("button", { name: "Pause" }).click();
    await expect(mini(page)).toHaveAttribute("data-state", "paused");
    await mini(page).getByRole("button", { name: "Play" }).click();
    await expect(mini(page)).toHaveAttribute("data-state", "playing");
    await mini(page).getByRole("button", { name: "Pause" }).click();
    await expect(mini(page)).toHaveAttribute("data-state", "paused");

    // Queue: reorder, remove, clear
    await mini(page).locator(".mini-open").click();
    await expect(page).toHaveURL(/\/rooms\/music/);
    await page.getByRole("tab", { name: /Queue/ }).click();
    const rows = page.getByTestId("queue-list").locator("li");
    await expect(rows).toHaveCount(3);
    await page.getByRole("button", { name: "Move Test Tone C (659 Hz) up" }).click();
    await expect(rows.nth(1)).toContainText("Test Tone C");
    await expect(rows.nth(2)).toContainText("Test Tone B");
    await page.getByRole("button", { name: "Remove Test Tone A (440 Hz) from the queue" }).click();
    await expect(rows).toHaveCount(2);
    await expect(page.getByTestId("deck-title")).toHaveText("Test Tone B (554 Hz)"); // the current song is untouched
    await page.getByRole("button", { name: "Remove Test Tone B (554 Hz) from the queue" }).click(); // remove the current one
    await expect(page.getByTestId("deck-title")).toHaveText("Test Tone C (659 Hz)"); // the next song slides in
    await expect(mini(page)).toHaveAttribute("data-state", "paused");
    await page.getByRole("button", { name: "Clear queue" }).click();
    await expect(page.getByTestId("queue-empty")).toBeVisible();
    await expect(mini(page)).toHaveAttribute("data-state", "empty");
  });

  test("a song that ends moves on by itself; repeat and shuffle buttons work; queue survives reload", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await signIn(page, "/rooms/music");
    await page.getByRole("tab", { name: /Library/ }).click();
    await page.getByRole("button", { name: "Play Test Tone C (659 Hz)" }).click(); // 20s, last in the list
    await expect(mini(page)).toHaveAttribute("data-state", "playing");
    // Jump near the end: with repeat off the last song ends and stops
    await audio(page).evaluate((a: HTMLAudioElement) => (a.currentTime = a.duration - 0.6));
    await expect(mini(page)).toHaveAttribute("data-state", "paused", { timeout: 8000 });
    // Repeat all: ending the last song wraps to the first
    await page.getByRole("button", { name: /^Repeat off/ }).click();
    await expect(page.getByRole("button", { name: /^Repeat all/ })).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("deck-toggle").click();
    await expect(mini(page)).toHaveAttribute("data-state", "playing");
    await audio(page).evaluate((a: HTMLAudioElement) => (a.currentTime = a.duration - 0.6));
    await expect(page.getByTestId("deck-title")).toHaveText("Test Tone A (440 Hz)", { timeout: 8000 });
    await expect(mini(page)).toHaveAttribute("data-state", "playing");
    await page.getByRole("button", { name: /^Shuffle off/ }).click();
    await expect(page.getByRole("button", { name: /^Shuffle on/ })).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("tab", { name: /Queue/ }).click();
    await expect(page.getByTestId("queue-list").locator("li")).toHaveCount(3);
    await page.reload();
    await expect(page.getByTestId("deck-title")).toHaveText("Test Tone A (440 Hz)");
    await expect(mini(page)).toHaveAttribute("data-state", "paused"); // never auto-plays after a reload
    await expect(page.getByRole("button", { name: /^Shuffle on/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Repeat all/ })).toBeVisible();
  });
});

test.describe("player with no music source", () => {
  test.use({ baseURL: EMPTY_BASE });

  test("honest empty state; songs from this device work and persist; bad input is refused", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await signIn(page, "/rooms/music");
    await expect(page.getByTestId("music-empty")).toBeVisible();
    await expect(page.getByTestId("music-empty")).toContainText("no sample songs");
    await expect(mini(page)).toHaveAttribute("data-state", "empty");
    await expect(mini(page).getByRole("button", { name: /Play/ })).toBeDisabled();
    await expect(page.getByTestId("deck-toggle")).toBeDisabled();

    await page.getByRole("tab", { name: "Add songs" }).click();
    await expect(page.getByTestId("source-folder")).toHaveText("Not set up");
    await page.getByRole("button", { name: "Add link" }).isDisabled();
    await page.getByLabel("Song link").fill("javascript:alert(1)");
    await page.getByRole("button", { name: "Add link" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Only https links" })).toBeVisible();
    await page.getByLabel("Song link").fill("https://example.com/page.html");
    await page.getByRole("button", { name: "Add link" }).click();
    await expect(page.getByRole("status").filter({ hasText: "should end in a song file" })).toBeVisible();

    await page.getByTestId("file-input").setInputFiles([
      { name: "Device Tone.wav", mimeType: "audio/wav", buffer: readFileSync(tonePath(2)) },
      { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not audio") },
    ]);
    await expect(page.getByRole("status").filter({ hasText: "Added 1 song" })).toContainText("1 file was skipped");
    await expect(page.getByTestId("deck-title")).toHaveText("Device Tone");
    await page.getByTestId("deck-toggle").click();
    await expect(mini(page)).toHaveAttribute("data-state", "playing");
    await expect.poll(() => audioTime(page), { timeout: 8000 }).toBeGreaterThan(0.5);
    await page.getByTestId("deck-toggle").click();

    await page.reload();
    await page.getByRole("tab", { name: /Library/ }).click();
    await expect(page.getByTestId("library-list").locator("li")).toHaveCount(1);
    await expect(page.getByTestId("deck-title")).toHaveText("Device Tone");
    await page.getByRole("button", { name: /Remove .* from this device/ }).click();
    await expect(page.getByTestId("music-empty")).toBeVisible();
  });

  test("a link that cannot play shows a plain error instead of pretending", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await signIn(page, "/rooms/music");
    await page.getByRole("tab", { name: "Add songs" }).click();
    await page.getByLabel("Song link").fill("http://127.0.0.1:9/never.mp3");
    await page.getByRole("button", { name: "Add link" }).click();
    await page.getByRole("tab", { name: /Library/ }).click();
    await page.getByRole("button", { name: /^Play never/ }).click();
    await expect(page.getByTestId("deck-error")).toContainText("Could not play");
    await expect(mini(page)).toHaveAttribute("data-state", "paused");
    await page.getByRole("button", { name: /Remove never from this device/ }).click();
  });
});

test.describe("layout and screenshots", () => {
  test.use({ baseURL: BASE });

  for (const [name, w, h] of SIZES) {
    test(`fits ${name}: no sideways scroll, big tap targets, mini player on screen`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await signIn(page, "/rooms/music");
      await page.getByRole("tab", { name: /Library/ }).click();
      await page.getByRole("button", { name: "Play Test Tone A (440 Hz)" }).click();
      await expect(mini(page)).toHaveAttribute("data-state", "playing");
      await audio(page).evaluate((a: HTMLAudioElement) => (a.currentTime = 14));
      await page.waitForTimeout(300);
      await settle(page);
      await noOverflow(page, name);

      const targets = [
        mini(page).getByRole("button", { name: "Previous song" }),
        mini(page).getByRole("button", { name: /Pause|Play/ }),
        mini(page).getByRole("button", { name: "Next song" }),
        page.getByTestId("deck-toggle"),
        page.locator(".transport").getByRole("button", { name: "Next song" }),
        page.locator(".transport").getByRole("button", { name: "Previous song" }),
        page.getByRole("button", { name: /^Shuffle/ }),
        page.getByRole("button", { name: /^Repeat/ }),
        page.getByRole("slider", { name: "Seek within the song" }),
        page.getByRole("tab", { name: /Queue/ }),
      ];
      for (const t of targets) {
        const b = await t.boundingBox();
        expect(b, "control is visible").toBeTruthy();
        expect(b!.width, `${name} control width`).toBeGreaterThanOrEqual(42);
        expect(b!.height, `${name} control height`).toBeGreaterThanOrEqual(42);
        expect(b!.x + b!.width, `${name} control inside the screen`).toBeLessThanOrEqual(w);
      }
      const mb = await mini(page).boundingBox();
      expect(mb!.x).toBeGreaterThanOrEqual(0);
      expect(mb!.x + mb!.width).toBeLessThanOrEqual(w);
      expect(mb!.y + mb!.height).toBeLessThanOrEqual(h);

      await page.evaluate(() => document.querySelector(".room-stage")?.scrollTo(0, 0));
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${outDir}/music-deck-playing-${name}.png` });

      await page.getByRole("tab", { name: /Queue/ }).click();
      await page.locator(".deck-tabs").scrollIntoViewIfNeeded();
      await page.evaluate(() => document.querySelector(".room-stage")?.scrollTo(0, 9999));
      await settle(page);
      await noOverflow(page, `${name} queue`);
      await page.screenshot({ path: `${outDir}/music-queue-${name}.png` });

      await page.getByRole("tab", { name: /Library/ }).click();
      await settle(page);
      await noOverflow(page, `${name} library`);
      await page.screenshot({ path: `${outDir}/music-library-${name}.png` });

      await page.getByRole("tab", { name: "Add songs" }).click();
      await settle(page);
      await noOverflow(page, `${name} add`);
      await page.screenshot({ path: `${outDir}/music-add-${name}.png` });

      // Mini player on another room
      await page.evaluate(() => document.querySelector(".room-stage")?.scrollTo(0, 0));
      await page.goto("/");
      await settle(page);
      await expect(mini(page)).toBeVisible();
      await noOverflow(page, `${name} bridge`);
      await page.screenshot({ path: `${outDir}/music-mini-bridge-${name}.png` });
    });

    test(`empty state at ${name}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(`${EMPTY_BASE}/login`);
      await signIn(page, `${EMPTY_BASE}/rooms/music`);
      await settle(page);
      await noOverflow(page, `${name} empty`);
      await expect(page.getByTestId("music-empty")).toBeVisible();
      await page.screenshot({ path: `${outDir}/music-empty-${name}.png` });
    });
  }
});
