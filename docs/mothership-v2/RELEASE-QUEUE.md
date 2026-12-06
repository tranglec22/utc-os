# YouTube Release Queue

Room: `/rooms/release-queue` ("YouTube Release Queue", in the Music deck). Added Saturday, December 5, 2026.

**What it is.** A plan and an approval step for a run of videos (the 32 "Lost in The Fire" tracks): import a track list, give each video a title, put them on a schedule, group them into batches of four, and approve each batch by hand.

**What it is not.** A publisher. **YouTube is not connected and nothing uploads.** The room says so at the top ("YouTube: not connected — nothing will upload"), an approved batch only moves to "Approved — waiting for YouTube connection", and there is no code path that contacts YouTube. TikTok and Instagram Reels are shown as "not connected" too.

## The approval flow

1. **Import** a list (paste JSON or CSV, or press "Read the server manifest"). Titles default to exactly the track title.
2. **Build the schedule.** Pick a start date. Default: one video every 2 days at 6:00 PM New York time, in batches of 4. Visibility can only be private or unlisted. Public is refused by the screen, the API and the database.
3. **Edit if needed.** Shift all dates, move a song earlier or later (the songs trade places, the dates stay in order), skip a song, change a title, description, visibility, treatment or one date.
4. Each batch starts as **Waiting for Cody**. Cody taps **Approve batch N** (or Reject).
   - Approve records his email and the time. It is **final**: a second decision, from anyone, is a 409.
   - A batch can only be approved if every video in it has a date and is marked ready.
   - After a decision the videos in that batch are **locked** (no edit, move, skip, shift, treatment change or removal). The database enforces this, not only the screen.
5. An approved batch shows **"Approved — waiting for YouTube connection"**. That is the end of the road today. Nothing is sent.

Rebuilding the schedule only touches videos that are not skipped and not in a decided batch. New batches are numbered after the decided ones.

## The default schedule (example)

32 tracks, starting **Saturday, December 12, 2026**, one every 2 days at 6:00 PM New York time:

- Track 1: Sat Dec 12, 2026, 6:00 PM ET (23:00 UTC)
- Track 2: Mon Dec 14
- Batch 1 = tracks 1–4 (Dec 12–18), batch 2 = tracks 5–8 (Dec 20–26), … batch 8 = tracks 29–32
- Track 32 (the last): **Fri Feb 12, 2027, 6:00 PM ET**. That is 62 days after the first.

6:00 PM stays 6:00 PM across daylight saving (a start on March 12, 2027 gives 23:00 UTC, then 22:00 UTC from March 14). This is covered by a unit test.

## Treatments

Each video has a treatment, default **visualizer**; the other two are **snippet** and **full**. The treatment can be set per video, for a chosen few, or for all at once. Counts per treatment (and skipped) show at the top.

- A **snippet** is a 15–30 second vertical short. It shows "Format: vertical short" and its destination is **YouTube Shorts only**. A snippet can't go anywhere else: TikTok and Instagram Reels are shown as "not connected" and aren't selectable.
- The video files themselves are made privately, outside this repository. The queue only references them through the private manifest.

## The private manifest

The server can read a list from a file you point it at with `MOTHERSHIP_RELEASE_MANIFEST=/absolute/path/to/uploads.json` (server environment only). Columns, in any case or spelling close to these: `track#`, `title`, `description`, `visibility` (private or unlisted), `file path`, `ready`. Optional: `treatment`, `clip seconds`. JSON (a list, or an object holding `tracks`/`uploads`) or CSV both work.

- Keep the file **outside the repo**. `uploads.json` and `lwn-private-media/` are in `.gitignore` as a second line of defence.
- The file path is never stored, shown or returned. Only the file **name** is kept (the folder part is cut off the moment it is read), and the database rejects a name that contains a slash.
- The path in the environment variable is never sent to the browser or put in an error message.
- A row with `visibility: public` is refused with the row number. One bad row imports nothing.
- Importing again is safe: new track numbers are added, and for existing ones only `ready` and the file name are refreshed. Titles, dates and choices you made are never overwritten, and decided batches are never touched.
- No song audio, Drive IDs or tokens belong in this repo or in the database.

## Saving, races and the device fallback

- With a database, every change is one transaction under the restricted `mothership_app` role with row-level security, takes a per-workspace lock, and adds an audit row. A stale list or video revision is a 409. Cross-site writes are 403. The room is labelled "Saved to database".
- Without a database the same plan is kept on this device ("Saved on this device"), using the same functions. An approval made on a device is **a note on that device** and the screen says so. Copy-from-device adds the device's videos to the database; **dates and decisions are not copied**: build the schedule and approve there.
- Audit rows hold counts, field names and enum values, never titles, descriptions or file names.
- Tables: `release_items`, `release_batches` (migration `0013`). A batch can only be `waiting`, `approved` or `rejected`. There is no "uploaded" state to be in.

## Connecting YouTube later (not done, not started)

Nothing below exists yet. It is the plan, and every step needs Cody.

1. **Google Cloud project** owned by Cody: enable the *YouTube Data API v3*, set up the OAuth consent screen, create an OAuth client (a "Web application" with a redirect URL on the app's own host). Client ID and secret go in the host's **server** environment, never in the repo or the browser.
2. **Scope.** Only `https://www.googleapis.com/auth/youtube.upload`. Authorize once as the channel owner and store the refresh token **server-side only** (encrypted, in the vault or a secret store). Tokens are never sent to the browser.
3. **Adapter.** `src/lib/release/publisher.ts` holds the `ReleasePublisher` interface. Today the only implementation is `notConnectedPublisher`, and nothing calls `upload`. A real adapter would:
   - upload only items from a batch with status `approved`, and re-check that status in the same transaction right before uploading;
   - upload as `private` or `unlisted` only (what the item says), never public, and set the scheduled publish time only if Cody wants YouTube to flip it;
   - read the file from the private location on the server, never from the browser;
   - record what really happened (video ID, or the failure and quota error), never a made-up success, and add an audit row;
   - never retry silently in a loop; a failure leaves the batch for Cody to look at.
   It would also need a new state (for example "uploaded" or "failed") added by a **new migration** and a new, separate owner-approved action. The current constraints deliberately don't allow it.
4. **Status.** `/api/release/status` calls `getPublisher().status()`. Only when a real adapter reports a verified connection should the room stop saying "not connected".
5. **Quota and audit (to verify against current YouTube documentation before relying on this).** The default API quota is 10,000 units a day and one upload costs about 1,600 units, so roughly six uploads a day. Videos uploaded through the API by a project that hasn't passed YouTube's API compliance audit may be locked to private until it does. A 15–30 second vertical snippet should appear as a Short, but the Shorts rules (length, aspect ratio) change, so check them too.

## Content ID warning

These are songs. Before anything is published, think about Content ID:

- If the tracks are distributed (for example through DistroKid or another distributor) and Content ID is switched on there, YouTube may match the uploads and place **claims on Cody's own videos**, or send revenue elsewhere. Know whether Content ID is enabled for these tracks and who owns the claim.
- Samples, interpolations, loops or any third-party audio in the tracks or in the visualizer art can trigger claims or blocks even if Cody owns the rest.
- A claim or strike on the channel can affect the whole channel, not just that video.
- Private and unlisted uploads can still be scanned.

This room can't check any of that. It is a reminder, not a clearance.

## Not built

Real uploads; YouTube sign-in; reading upload results; thumbnails; playlists; end screens; TikTok, Instagram Reels or any platform other than YouTube Shorts; automatic publishing on the scheduled time (nothing runs in the background); checking that the private files really exist or are really finished (`ready` is what the manifest says).
