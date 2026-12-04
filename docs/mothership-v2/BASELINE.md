# UTC.OS mothership-v2 baseline

Recorded Friday, December 4, 2026 (America/New_York).
Branch: `experimental/mothership-v2`, started from `main` at `e0b9074` ("Turn Agent Core into the shared live agent runtime", October 3, 2026, 11:02 p.m. ET).

This is a snapshot of what was already in the repo, not a claim that the live site was re-tested in a browser. The music player (PR #18) and the release-command branch were left out on purpose and can be pulled in later.

Live site: https://tranglec22.github.io/utc-os/ (served from `main`, unchanged).

## What this app is today

A phone-first static page (`index.html`, `assets/app.js`, `assets/styles.css`) plus a Node/Express "Agent Core" in `server/` that talks to PostgreSQL. There is no TypeScript, no React/Next.js, no user login, no job queue, and no vector search. A service worker and manifest make it installable. Agent Core uses one shared access key, not accounts.

## Built (real code, verified by reading or running tests)

- Coin flip between UP2CODE and Lil Wiznap, saved on the phone.
- Today: focus, commitment, tasks, evening review, habits, and goals, saved on the phone.
- Backup, import, and reset of local data (credentials stay out of the backup file).
- Agent Core server: memory remember/search, ingest review, daily rollup, encrypted vault, MCP endpoint. The 15 server tests passed when last run on this machine.
- Job Radar page reads `data/job-radar.json` (the file itself was last updated September 25, 2026).

## Stubbed (on-screen, fixture or placeholder)

- Command Center / Home, including "Coming soon" tiles. No AXION.
- Agent roster and chats (local keyword helper; optional browser call to OpenAI if Cody's key is saved; Agent Core reply if a URL and key are saved and the server is up — live server status is unknown).
- Brain Map: 12 of 38 sample nodes.
- Skills run counters, Forge, Studio, Mockup, Voice (picker only), local Search, Connections labels, Security local checks.
- Lessons 1–10: placeholder text with local notes.

## Missing

AXION, Pepper, Mission Control, Agent Board, Workflow Orchestrator, Approvals, Watchers, Google Drive file management, Cosmic Jukebox with VU meters, Mastering, Album Builder, Dojo video, Visualizer, PhotoCraft, Thumbnail Studio, Metricool, DistroKid, Digital Products, 100-Day Challenge, Survival Academy, Money Center, Research Scout, Usage Center, login / user accounts, Pittsburgh skyline art, and the year-3000 spacecraft look.

No agent portraits or artwork are in this repo (only the five app icons in `icons/`). Those images need to be found and identity-locked before any new pictures are made.

## Where user data lives

On the phone (or computer) in the browser, under keys that start with `utcos-shell:`. Nothing in this prefix is synced by the shell itself.

Data keys:

- `world`
- `activeAgent`
- `agentBeforeCreative`
- `dockAgent`
- `today`
- `habits`
- `goals`
- `lessons`
- `chats`
- `leads`
- `skillRuns`
- `memories`
- `knowledge`
- `settings`
- `sauceDecisions`
- `sauceProject`
- `voicePersona`

Credential keys (never written into a backup file):

- `aiKey`
- `aiVerified`
- `coreKey`
- `coreVerified`

Also stored on the device, but not treated as private by the current backup code: `aiModel`, `coreUrl`. A backup file may include those two. That is existing behavior, recorded here so it is not silently changed.

Backup file shape:

```json
{
  "format": "utcos-shell-backup",
  "version": 1,
  "note": "…",
  "exportedAt": "ISO date",
  "keys": { "utcos-shell:world": "\"up2code\"" }
}
```

Each value in `keys` is the raw localStorage string (already JSON). Import only accepts keys with the `utcos-shell:` prefix, skips the four credential keys, and skips values that are not valid JSON. After a confirmed import, existing credential keys on that device are kept.

The server database (if Render is running) also holds memories, memory versions, an ingestion inbox, agent events, and encrypted vault entries. Whether that database has live data is unknown.

## Preservation rule

Do not wipe `utcos-shell:` keys. Do not change the backup format without a one-time importer. Keep the live GitHub Pages site on `main` until Cody says otherwise.
