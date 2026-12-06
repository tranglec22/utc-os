# Feature-status matrix (spec sections 1–50)

Recorded Friday, December 4, 2026 (America/New_York).
Source of truth: Cody's 50-section Cosmic Mothership / UTC.OS V2 directive.
Compared against repo `main` at `e0b9074` (the base of `experimental/mothership-v2`).
Unmerged branches are noted, not treated as live.

Status:

- **Built** — real working code, verified by reading or running tests. Not re-tested in a browser unless said.
- **Partial** — some real code, incomplete or not wired end-to-end.
- **Stubbed** — on-screen placeholder, fixture, or mock data.
- **Missing** — not found.

This is a planning inventory, not an acceptance certificate.

| # | Section | Status | Notes |
|---|---------|--------|-------|
| 1 | Primary mission | Partial | A reconstruction shell exists. It is not yet a unified personal OS. |
| 2 | System architecture (four pillars) | Missing | Second Brain, Agent Command, Production Studio, and Operations Engine are not a shared system. No unified identity, permissions, event bus, or standard operating loop. |
| 3 | Command Center | Stubbed | Home view with fixture counts, agent cards, and “Coming soon” tiles. No AXION console, briefing, approvals, or live system health. |
| 4 | AXION master intelligence | Missing | The name does not appear in the code. Closest piece is a keyword router to five agents. |
| 5 | Agent Command / Bot City | Stubbed | Team roster (core four + ten specialists) and a command dock. Pepper is missing. Server knows only Margaret, Kara, Jarvis, Sauce Sensei, and Bastion. Chats are a local helper, plus optional browser OpenAI or Agent Core if keys are saved. |
| 6 | Multi-model AI engine | Missing | Server has one OpenAI-compatible adapter. No provider registry, no Grok / Claude / Gemini / local routing, no fallback, no cost budgets, no AXION orchestration. Browser still can store an OpenAI key, which section 37 forbids for production keys. |
| 7 | Second Brain | Partial | Local Memory/Knowledge screens, a public JSON feed, and a real server memory API (remember, search, versions, Bastion review, daily rollup). No full private vault UI and no proven live database contents. |
| 8 | Brain Map / knowledge graph | Stubbed | SVG map with 12 of 38 fixture nodes. Not a live graph and not 3D. |
| 9 | Universal Inbox and capture | Partial | Server `ingestion_inbox` and review endpoints exist. No real inbox UI and no Gmail / Drive / other capture. |
| 10 | File management (Google Drive) | Missing | No Drive file manager on this branch or on `main`. The music player on this branch can try a share link to one song (Google may refuse). PR #18, which first added that, stays unmerged. |
| 11 | Mission Control | Missing | |
| 12 | Agent Board | Missing | Team page is a roster, not a task board. |
| 13 | Workflow Orchestrator | Missing | No workflow tables, workers, or queue. |
| 14 | Skills Engine | Stubbed | Fixture skills with local “complete one run” counters. Skills are not executable. |
| 15 | Action Center / approvals | Missing | Not on `main`. The unmerged release-command branch has a local, browser-only approval list for campaign drafts. |
| 16 | Watchers and Autopilot | Missing | Closest pieces are GitHub Actions cron jobs (Job Radar, daily rollup). |
| 17 | Today / personal operations | Built | Focus, commitment, tasks, evening review, habits, and goals, saved in `utcos-shell:` keys. |
| 18 | UP2CODE business department | Stubbed | Forge and Lead Center. Lead stage and notes save locally. Estimate / contacted buttons are disabled. |
| 19 | Job Radar / Lead Center | Partial | Reads `data/job-radar.json`. That file was last updated September 25, 2026. The six-hour workflow runs, but refresh needs a repo secret that is unverified. |
| 20 | Luxury Forge / Product Forge | Stubbed | Form with an example fill and local-engine copy. |
| 21 | Lil Wiz-Nap music department | Built (local) | Owner-gated music deck at `/rooms/music`: play/pause, next/previous, scrubber, queue, track info, cover-art slots, a mini player that stays put between rooms, and Media Session (lock screen) controls. Songs come from files picked on the device, a media folder, or a link list. Nothing is built in; an empty state is shown when there is no source. PR #18 stays unmerged; its ideas were reused, not merged. Unverified: real phone lock screen, Fold playback, real songs, Drive streaming, screen-off play, and it is not hosted. See `MUSIC-PLAYER.md`. |
| 22 | Cosmic Jukebox | Built (local) | Same owner-gated player at `/rooms/jukebox`: library, queue, and the persistent mini player. No VU meters or library wall yet. Same unverified list as section 21. PR #18 stays unmerged. |
| 23 | Audio Mastering Studio | Missing | |
| 24 | Album Builder | Missing | Studio has an “Album” format label only. |
| 25 | Dojo music video system | Missing | “Inside the Dojo” is a studio world name only. |
| 26 | Audio Visualizer Studio | Missing | |
| 27 | PhotoCraft image studio | Missing | |
| 28 | Thumbnail Studio | Missing | Mockup view is a four-step stub. |
| 29 | Social Command Center | Missing | No Metricool code. |
| 30 | Release Management | Missing | Not on `main`. Unmerged release-command branch: local campaign drafts, no DistroKid or other platform API. |
| 31 | Digital Product Suite | Missing | |
| 32 | 100-Day Challenge | Missing | Lessons 1–10 are placeholder text with local notes. |
| 33 | Survival Academy | Missing | Pepper and the academy are not in the app. Eighteen survival guides and the springs map exist outside this repo (see the migration plan). They are not logged into Second Brain. |
| 34 | Money Center | Missing | Home “Profit” tile says Coming soon. |
| 35 | Research Scout | Missing | Job Radar’s refresh script can call Grok search; that is a separate feed job, not this department. |
| 36 | Connections and tool registry | Stubbed | Connections view. “Connected” labels for Lead Radar and live web search are hardcoded, not live checks, except the Agent Core test button. |
| 37 | Connections Vault / Secret Vault | Partial | Server vault (`pgp_sym_encrypt`, `/v1/vault`, tests pass). UI is only a landing page. One shared access key. The browser still stores `aiKey` / `coreKey` in localStorage, which this section forbids for production secrets. |
| 38 | Security and system administration | Partial | Bastion review on the server is real code. The Security screen is a local-check fixture. No admin accounts or audit UI. |
| 39 | Voice operating system | Stubbed | Voice persona is saved. OpenAI voice is disabled. No speech recognition or spoken OS. |
| 40 | Global Search / Ask UTC.OS | Stubbed | Client filter of fixture cards. Server has full-text memory search, not wired to this screen. |
| 41 | Usage Command Center | Missing | |
| 42 | Event bus and activity timeline | Partial | `agent_events` table exists. No event bus and no timeline UI. |
| 43 | Visual design system | Partial | Current shell is obsidian and gold, not the year-3000 bridge. Starter tokens are in `DESIGN-ANCHOR.md` and are not applied. Reference image file is still pending. |
| 44 | Android / Samsung Fold | Partial | Phone-first PWA with a service worker. No verified cover / unfolded / DeX layouts. Offline indicator not verified. |
| 45 | Recommended technical foundation | Partial | Node, Express, PostgreSQL, PWA, GitHub Actions, and a basic MCP layer exist. Missing: TypeScript, React/Next.js, vector search, job queue, durable workers, SSE/WebSockets, multi-provider adapters, user auth. |
| 46 | Database and data model | Partial | Tables: memories, memory_versions, ingestion_inbox, agent_events, vault_entries. Missing: users, sessions, agents, tasks, workflows, approvals, connections, usage, and pgvector. |
| 47 | Development and branch strategy | Partial | Repo inspected; functional code vs stubs documented; assets and `utcos-shell:` format recorded; backup round-trip test added. This branch is the experimental line. Migration plan is in `MIGRATION-PLAN.md`. Later steps (new UI, backend integration, comparison) are not done. `main` is unchanged. |
| 48 | Implementation priorities (phases 1–7) | Partial | Phase 1 is started (foundation docs, data-preservation check, design tokens). Phases 2–7 are not started. |
| 49 | Acceptance testing | Partial | Backup round-trip tests pass locally (5/5). Server tests pass (15/15). Most acceptance items in the spec are not yet met. |
| 50 | Final deliverables | Partial | Experimental branch, baseline inventory, feature matrix, migration plan, and a data-preservation test are underway. Schema migrations, setup/API docs, screenshots, and a side-by-side comparison are not done. |

Counts on `main` (treating process sections 47–50 by current progress, not as “done”):

- Built: 1 (Today)
- Partial: 16
- Stubbed: 12
- Missing: 21


## `experimental/mothership-v2` status (updated Saturday, December 5, 2026, America/New_York)

The matrix above describes `main`. This section tracks what the v2 branch adds. Nothing here is deployed.

Extra status words used here:

- **Built (local)** — real code, verified by tests run on the dev box. Not running on any real host.
- **Unverified** — written, but not checked against a real provider or a real deployment.
- **Not connected** — needs an account, keys, or a server that doesn't exist yet. The app says so instead of pretending.

| # | Area | Status | Notes |
| --- | --- | --- | --- |
| 38 | Owner authentication | Built (local) | Single allowlisted owner, server-side scrypt passphrase check, signed HttpOnly session cookie, every route gated by `src/proxy.ts` plus a server check in the rooms layout. 11 unit tests and 7 browser tests. See `OWNER-LOGIN.md`. |
| 38 | Locked-by-default | Built (local) | With no owner configured, every route goes to a **Locked** login page with no form. Placeholder values from `.env.example` are rejected (tested). |
| 38 | Session management | Partial | 12-hour sessions, sign-out on this device, sign out everywhere by rotating the session secret. No session list or per-device revoke yet. |
| 38 | Login rate limiting | Partial | 5 failures → 15-minute lockout, in one server process only. Needs a shared store if it ever runs on several instances. |
| 38 | Account recovery / MFA | Missing | Recovery is re-running `npm run auth:hash`. No passkey or authenticator yet. |
| 38 | Owner login on a real host | Not connected | No host is chosen and no real owner values exist. Cody sets three server env vars himself (see `OWNER-LOGIN.md`). |
| 38 | Security audit log | Partial | `audit_records` is append-only and tested. Every database write (documents, backup import, memories) now adds an audit row in the same transaction; reads and sign-ins are not logged. No audit screen yet. |
| 37 | Secrets stay off the browser | Built (local) | Owner hash, session key, and email are server-only env vars; tests confirm the session cookie isn't readable from page JavaScript. The v2 app has no AI-key fields. |
| 44 | Login on phone / Fold | Built (local) | Screenshots and no-overflow checks at 375×800 (phone), 344×882 (Fold closed), 768×900 (Fold open). Not tried on a physical Fold. |
| 44 | Service worker privacy | Built (local) | Pages are never cached. Only public static files are cached, plus a content-free offline page. |
| 46 | Database schema v2 | Built (local) | Nine Postgres migrations cover all 33 entities in section 46. Stable UUID ids and workspace row-level security. 9 tests on PGlite. See `DATA-MODEL.md`. |
| 46 | Existing data migration | Built (local) | Tested against the real `server/db/schema.sql`: legacy memories, events, and vault rows keep their ids, gain a workspace, and old-style inserts still work. |
| 46 | Database on a real server | Not connected | Not applied to any production, staging, Supabase, Neon, or Render database. |
| 46 | Server API behind owner login | Built (local) | `/api/storage/status`, `/api/documents/*`, `/api/memories/*`. Owner session required (401 otherwise), same-origin required for writes, workspace-scoped through the `mothership_app` role. 11 data-layer unit tests (plus schema and backup tests) and 9 browser tests. See `DATA-MODEL.md`. |
| 46 | Today room on the database | Built (local) | Reads and writes focus, commitment, key tasks, evening review, habits, goals. Label says **Saved to database** or **Saved on this device**. Verified only against a local PGlite database. |
| 46 | Second Brain room (memories) on the database | Partial | Add, list, archive, copy from device. Memories only: no knowledge library, no Brain Map, no search, no version history. |
| 46 | Settings backup import/export | Built (local) | Import goes to the device and, if connected, the database. Export rebuilds a shell backup from the device and database. Credentials never imported or exported. Round-trip tested. |
| 46 | Device fallback | Built (local) | With no database, or if a write fails, data is kept on the device with an honest label. Nothing is moved to the database without the owner pressing Copy. |
| 9 | Universal Inbox on the database | Partial | Capture a typed note, mark processed or rejected, reopen, delete. Uses the existing `ingestion_inbox` table. Only things typed in by hand: no email, Drive or form capture, and Bastion review is not connected (never marked). Database or device, honestly labelled. |
| 10 | File Management on the database | Partial | An index of names, types, sizes and https links (file contents are never stored). Google Drive is Not connected. No upload, preview or search. |
| 11 | Mission Control on the database | Partial | Missions with objective, lead and status. No deadlines, briefs, progress, or agent execution. |
| 12 | Agent Board on the database | Partial | Tasks with assignee, priority and status, moved by hand. No agent picks tasks up or works them. |
| 46 | Workflow Orchestrator drafts on the database | Partial | Draft workflows (name and steps) saved with versions. Nothing can run, schedule or send: the engine, runs, retries and approvals are Not built. |
| 46 | Record-room API hardening | Built (local) | One API for five rooms. Owner session, same-origin on writes, restricted role with row-level security, an audit row per write, a 409 on a stale `rev`, idempotent copy from device. 10 unit tests and 10 browser tests. |
| 5 | Bot City on the database | Partial | The 16-agent roster (names, roles, portrait status come from code) with a state and a note per agent saved in `agents` and `agent_profiles`. Agents can be set offline, paused or retired only: available and busy are refused (400) because no agent runtime exists. Every agent shows "AI connection: none. Not connected." No chat, offices, reporting lines or tasks. Adding the crew to the database is an explicit button. Database or device, honestly labelled. |
| 15 | Action Center (approvals) on the database | Partial | Hand-typed approval requests. Always created pending (the table's guard trigger refuses an app-role insert that starts decided). Decisions are approved, rejected or cancelled, once and final, with the owner's email and time recorded; a stale or second decision is a 409. No delete. **Approving records a decision only: nothing is sent, published, bought or deployed, and no code path executes an approved item.** Agents do not create requests. On a device, decisions are notes on that device and are never imported as decisions. |
| 14 | Skills Engine drafts on the database | Partial | Skill drafts (name, description, instructions) with versions. `enabled` is never turned on. Run history is empty and says so. The engine that would run a skill is Not built. |
| 16 | Watchers and Autopilot (watch list) on the database | Partial | A watch list of the ten kinds in the spec plus custom, with a cadence. **Nothing runs: there is no background worker.** Every watcher says "Not running — no background worker exists" and "Last check: never". There is no on switch, and the table refuses `enabled` without a recorded run. No alerts. |
| 46 | Crew, approvals, skills and watchers: API hardening | Built (local) | Same rules as the other record rooms: owner session (401), same-origin on writes (403), restricted role with row-level security, an audit row in the same transaction as each write, 409 on races, idempotent copy from device. Migration `0012`. 13 new unit tests, 1 new schema test, 14 new browser tests. |
| 30 | YouTube Release Queue (plan and approval only) | Partial | New room `/rooms/release-queue`. Import a track list (paste JSON or CSV, or the server reads a private manifest named by `MOTHERSHIP_RELEASE_MANIFEST`), titles default to exactly the track title (optional template), a schedule of one video every 2 days at 6:00 PM New York time (private or unlisted only), batches of four, each **Waiting for Cody** until he approves or rejects it (his email and time recorded, final, 409 on a second decision, videos locked afterwards). Per-video treatment (visualizer by default, snippet or full) with counts; snippets are vertical shorts for YouTube Shorts only. Shift, skip and reorder. **YouTube is not connected and nothing uploads: an approved batch only reads "Approved — waiting for YouTube connection".** Database or device, honestly labelled; a device approval is a note only. See `RELEASE-QUEUE.md`. |
| 30 | YouTube upload adapter | Not connected | Only a stub interface (`publisher.ts`) whose one implementation says not connected. No OAuth, no tokens, no API calls. Docs say how to connect it later. TikTok and Instagram Reels: not connected. |
| 46 | Release queue API hardening | Built (local) | Owner session (401), same-origin writes (403), restricted role with row-level security, a per-workspace lock, an audit row in the same transaction, 409 on a stale revision, idempotent import and copy from device. The database refuses public visibility, an uploaded state, folder paths in file names, a snippet that is not a Short, a decision without a person and time, changes to a decided batch, and approving a batch with videos that are not ready. Migration `0013`. 24 new unit tests and 9 new browser tests. |
| 46 | Other rooms on the database | Missing | Money, Research, Connections, Vault, Security, Voice, Search, Usage, Activity, UP2CODE, Job Radar, Forge and the music studio rooms are still placeholders. |
| 46 | Hosted Postgres driver (Vercel + Neon plan) | Unverified | Code and `HOSTING.md` only. Used only with `MOTHERSHIP_ALLOW_REMOTE_DB=1` and a `postgres://` address. TLS required and verified, schema never changed by the app (`npm run db:migrate:remote` is run by hand), restricted role enforced. Tested against a local TLS stand-in (untrusted cert refused, no-TLS refused, migrations, data layer, rollback). Never run against real Neon or Vercel. |
| 46 | Remote database account | Not connected | No Neon or Vercel account exists and none was created. Cody creates them himself. |
| 46 | Database on a real host | Unverified | The local PGlite database lives on the server's disk or in memory. A host with no persistent disk would lose it. Not tried on any real host. |
| 46 | Real Postgres server compatibility | Unverified | Tested on PGlite only (Postgres 19 in WebAssembly). Managed hosts may block `CREATE ROLE`; migration 0009 handles that with a notice. |
| 46 | Vector search | Missing | No pgvector yet. |
