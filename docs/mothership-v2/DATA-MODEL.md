# Data model v2 (spec section 46)

Added Saturday, December 5, 2026 (America/New_York). Experimental branch only.

**Not applied to any server.** The migrations have run only on in-memory and local-folder PGlite (Postgres compiled to WebAssembly) on the development box. No production, staging, Supabase, Neon, or Render database was touched.

## Files

- Migrations: `apps/mothership/db/migrations/0001_…` to `0011_…` (plain PostgreSQL 13+ SQL)
- Runner: `apps/mothership/src/lib/db/migrate.ts` — each file runs in its own transaction and is recorded in `schema_migrations` with a SHA-256 checksum. Editing an applied file is refused.
- Dev command: `npm run db:migrate` — applies to a local PGlite folder (`.data/pglite-dev`, gitignored). It cannot connect to a remote database. `npm run db:migrate:remote` is the separate, guarded command for a hosted database (see `HOSTING.md`). `npm run db:migrate -- --dry-run` lists pending files.
- Tests: `apps/mothership/src/lib/db/schema.test.ts`

## Spec 46 entity → table

| Entity | Table | Migration |
| --- | --- | --- |
| Users | `users` | 0001 |
| Workspaces | `workspaces` (+ `workspace_members`) | 0001 |
| Agents | `agents` | 0003 |
| Agent profiles | `agent_profiles` | 0003 |
| Conversations | `conversations` | 0003 |
| Messages | `messages` | 0003 |
| Memories | `memories` (existing table, extended) | 0002 |
| Knowledge items | `knowledge_items` | 0004 |
| Graph nodes | `graph_nodes` | 0004 |
| Graph relationships | `graph_relationships` | 0004 |
| Files | `files` | 0004 |
| Projects | `projects` | 0005 |
| Tasks | `tasks` | 0005 |
| Missions | `missions` | 0005 |
| Workflows | `workflows` | 0005 |
| Workflow runs | `workflow_runs` | 0005 |
| Skills | `skills` | 0005 |
| Tools | `tools` | 0005 |
| Connections | `connections` | 0005 |
| Approvals | `approvals` | 0005 |
| Events | `agent_events` (existing table, extended) | 0002 |
| Leads | `leads` | 0006 |
| Customers | `customers` | 0006 |
| Estimates | `estimates` | 0006 |
| Songs | `songs` (+ `album_tracks`) | 0007 |
| Albums | `albums` | 0007 |
| Audio versions | `audio_versions` | 0007 |
| Artwork | `artwork` | 0007 |
| Releases | `releases` | 0007 |
| Social campaigns | `social_campaigns` | 0007 |
| Financial records | `financial_records` | 0008 |
| Snapshots | `snapshots` | 0008 |
| Audit records | `audit_records` | 0001 |
| *(not in section 46)* Room documents | `room_documents` | 0010 |
| *(columns for the record rooms)* | `tasks.assignee_slug`, `missions.lead_agent_slug`, `device_ref` on tasks, missions, workflows, files | 0011 |

## Stable identifiers

Every table has a primary key. New tables use UUIDs (`gen_random_uuid()`), and the default workspace has a fixed id (`00000000-0000-4000-8000-000000000001`, slug `all-work`). `agent_events` keeps its existing `BIGSERIAL` id so current rows and references don't change.

## Workspace-level authorization

- Every workspace-owned table has `workspace_id` (NOT NULL, except `audit_records`, which can outlive a deleted workspace).
- Migration 0009 turns on Postgres row-level security for those tables. A request sets `app.workspace_id`; the `mothership_app` role then sees and writes only that workspace's rows. With no workspace set, it sees nothing.
- `mothership_app` cannot edit users, workspaces, or membership, and can only append to `audit_records`.
- The table owner role (used for migrations and by the existing server) is not forced through these policies, so today's server keeps working unchanged.

## Existing data is migrated, not duplicated

The existing `server/db/schema.sql` tables (`memories`, `memory_versions`, `ingestion_inbox`, `agent_events`, `vault_entries`) are reused:

- On the existing database, migration 0002's `CREATE TABLE IF NOT EXISTS` statements do nothing. It only adds `workspace_id`, backfills it from the old text `workspace` column (for example `All work` → `all-work`, `UP2CODE` → `up2code`), and then makes it required.
- A trigger fills `workspace_id` for anyone still inserting the old way, so the current server's writes keep working.
- No legacy column is dropped or renamed. No second memories or events table is created.
- The test loads the real `server/db/schema.sql`, inserts rows, runs every migration, and checks the same ids and content survive.

## Rules the database enforces

- **One owner.** At most one `users` row can have `role = 'owner'`.
- **Audit is append-only.** `audit_records` rejects UPDATE and DELETE.
- **No simulated AI replies.** A message with `author_type = 'agent'` must name its agent, `provider`, and `model`.
- **Honest connections.** New connections start `not_connected`. A row can't say `connected` without a recorded `last_success_at`.
- **Approval required:**
  - Tools with `external` or `financial` scope must require approval.
  - Sending an estimate, scheduling or releasing a release, and scheduling or running a social campaign each need an approval row.
  - An approved or rejected approval must record who decided and when.
- **Private by default.** Songs, artwork, files, and knowledge default to `private`. Financial records default to `vault`.

## How the app uses the database (added Saturday, December 5, 2026, America/New_York)

Local development is the default. A hosted Postgres path exists as code only (see `HOSTING.md`); nothing here has connected to a real or remote database.

**Turning it on locally.** Set `MOTHERSHIP_DATABASE_URL=pglite://memory` (throwaway) or `pglite:.data/pglite-app` (a local folder) in the server environment. The first request opens it and applies any missing migrations. Without it, rooms save on the device. A `postgres://` URL is **refused** with a plain-words reason and never contacted, unless `MOTHERSHIP_ALLOW_REMOTE_DB=1` is also set (a flag only Cody sets, later). With both set, the app uses the hosted Postgres driver (`pg`) with TLS required and verified, never changes the schema itself (migrations are run on purpose with `npm run db:migrate:remote`), and reports "not connected" with the reason if the database is behind, the restricted role isn't usable, or TLS can't be verified. On Vercel, PGlite is refused because there is no persistent disk. Migration `0011` adds a few columns the new rooms need (`assignee_slug`, `lead_agent_slug`, `device_ref`) and tries to grant `mothership_app` to the migration user.

**Rooms (part 1: Today, Second Brain, Settings).**

| Room | Database | Device fallback |
| --- | --- | --- |
| Today (focus, commitment, key tasks, evening review, habits, goals) | `room_documents` rows `today`, `habits`, `goals` | Same keys in browser storage, as before |
| Second Brain (memories only) | existing `memories` table, `source = 'mothership'` | Browser key `memories`, in the shell's own shape |
| Settings: backup import and export | `room_documents`, one row per shell data key | Device store only |

**Rooms (part 2, added Saturday, December 5, 2026): the record rooms.** One generic, table-driven API (`/api/records/<tasks|missions|inbox|workflows|files>`) serves five rooms. Rules shared with Today and Second Brain: owner session, same-origin on writes, the `mothership_app` role with row-level security, an audit row in the same transaction as every write, and device fallback with an honest label.

| Room | Table | What it does (and doesn't) | Device fallback key |
| --- | --- | --- | --- |
| Agent Board | `tasks` (+ `assignee_slug`) | Add, assign to a crew member, set priority 1-5, move between statuses, delete. No agent picks a task up. | `board-tasks` |
| Mission Control | `missions` (+ `lead_agent_slug`) | Add with objective and lead, set status, delete. No deadlines, briefs or progress. | `missions` |
| Universal Inbox | `ingestion_inbox` (existing table) | Capture a typed note, mark processed or rejected, reopen, delete. `bastion_state` is never changed: nothing marks a review that did not happen. | `inbox` |
| Workflow Orchestrator | `workflows` | Drafts only: a name and ordered steps. `enabled` is never turned on, the version bumps when steps change, and no run can start. `workflow_runs` stays empty. | `workflow-drafts` |
| File Management | `files` | An index of names, types, sizes, and https links. File contents are never stored, there is no column for them. Google Drive is not an option (not connected). | `file-index` |

**Rooms (part 3, added Saturday, December 5, 2026): Bot City, Action Center, Skills, Watchers** (migration `0012`). Approvals, Skills and Watchers use the same generic API (`/api/records/<approvals|skills|watchers>`). Bot City spans two tables and has its own routes: `GET /api/crew`, `POST /api/crew/seed`, `PATCH /api/crew/<slug>`, `POST /api/crew/copy`.

| Room | Table | What it does (and doesn't) | Device fallback key |
| --- | --- | --- | --- |
| Bot City | `agents` + `agent_profiles` | Who the crew are (name, role, portrait status) comes from the roster in code. The database stores each agent's state (offline, paused, retired only) and a note. Adding the crew is an explicit button, everyone starts offline. `available` and `busy` are refused: no runtime exists. No AI connection is shown as connected. | `agent-offices` |
| Action Center | `approvals` (+ `requested_by_slug`, `decided_by`, `device_ref`) | Requests are always created `pending`. The owner approves, rejects or cancels once. Decisions are final (a trigger refuses any later change) and record the owner's email and time. No delete. Nothing is executed or sent. Device copy imports pending requests only. | `approval-requests` |
| Skills Engine | `skills` (+ `device_ref`) | Draft name, description, instructions; version bumps when instructions change; `enabled` never set. Names are unique across versions (409). | `skill-drafts` |
| Watchers & Autopilot | `watchers` (new) | A watch list: kind (the ten spec kinds or custom), name, target, cadence. `enabled` and `last_run_at` are never set by the app, and a check constraint refuses `enabled` without a recorded run. Row-level security and `mothership_app` grants. | `watch-list` |

- **Audit.** `agent.seed`, `agent.update`, `agent.device_copy`, `approval.create`, `approval.update`, `skill.*`, `watcher.*`, `<kind>.device_copy`. Details hold field names and enum values, never summaries, notes, instructions or targets.
**Rooms (part 4): YouTube Release Queue** (migration `0013`, `release_items` and `release_batches`, own routes under `/api/release`). A plan and an approval step; it never uploads. See `RELEASE-QUEUE.md`. Device fallback key `release-queue`. The database enforces: visibility is private or unlisted, a batch is only waiting, approved or rejected, a decision needs a person and a time and is final, videos in a decided batch are locked, a batch with videos that are not ready can't be approved, `file_label` can't contain a slash, and a snippet always goes to YouTube Shorts.

- **Races.** An update must carry the `rev` the screen last saw. A stale `rev` is a 409. For approvals the revision is the status, so only the first decision wins.

- **Races.** An update must carry the `rev` the screen last saw. A stale `rev` is a 409, the screen says "This changed somewhere else", and reloads. (For the inbox, which has no `updated_at`, the revision is its status and notes.)
- **Copy from this device.** `POST /api/records/<entity>/copy` validates every item first (one bad item copies nothing), ignores device-only fields (ids, workspace, rev), and keeps each device id in `device_ref` (the inbox uses the existing `source_ref`). A second copy skips what is already there.
- **Audit.** Actions like `task.create`, `task.update`, `task.delete`, `inbox.update`, `workflow.create`, `file.create`, and `<kind>.device_copy`. Details hold field names and enum values (status, priority, assignee), never titles or text.
- **Not part of the shell backup.** The old UTC.OS shell has no tasks, missions, inbox, workflows or file index, so these device keys are not in the backup export.
- **Deletes are real.** Delete asks for confirmation and removes the row; the audit row stays.

Rooms with no wiring yet: Money, Research, Connections, Vault, Security, Voice, Search, Usage, Activity, and the other placeholders.

**Request path.** Browser → `/api/...` route → proxy gate (401 without the owner cookie) → owner check again in the handler → same-origin check on writes → one transaction that runs `SET LOCAL ROLE mothership_app` and sets `app.workspace_id` → the query and its audit row. Row-level security therefore applies to every app query. If the role is missing the call fails.

| Route | What it does |
| --- | --- |
| `GET /api/storage/status` | Says honestly whether the database is connected. Never returns paths or URLs. |
| `GET` / `PUT /api/documents/[key]` | Read and write one document. Only the shell data keys are allowed (never `aiKey` or `coreKey`). Writes carry `expectedVersion`, and a stale write gets a 409. Max 256 KB. |
| `POST /api/documents/import` | Imports a `utcos-shell-backup` file. Credentials are filtered out. |
| `GET /api/documents/export` | Rebuilds a `utcos-shell-backup` from the database. |
| `GET` / `POST /api/memories`, `DELETE /api/memories/[id]`, `POST /api/memories/copy` | List, add, archive, and copy device memories. Archive hides, it does not erase. Copy is safe to repeat. |

**Audit log.** Every write adds a row to `audit_records` in the same transaction as the write, so a write without its audit row cannot commit. The row records who (owner email), what (`room_document.write`, `backup.import`, `memory.create`, `memory.archive`, `memory.device_copy`), the target id, and sizes or counts. It never stores the text you wrote. Reads are not logged. Sign-ins are not logged yet.

**Labels.** Screens show **Saved to database** only when the server really answered from its database, and **Saved on this device** otherwise. If a database write fails, the data is kept on the device and the label says it was not saved to the database. When the database is on and a room's data exists only on the device, the screen says so and offers an explicit "Copy to database" button. Nothing is moved automatically, and the device copy is never deleted.

## Not done yet

- Not applied to any real database. Choosing and creating one (Neon, Supabase, Render Postgres, or other) is Cody's decision. The hosted driver is written and tested against a local TLS stand-in only; real Neon and Vercel are Unverified. See `HOSTING.md`.
- Only Today, Second Brain (memories) and backup import/export use the database (see below). Every other room is still a placeholder.
- Memory version history (`memory_versions`) is not written by the new app code yet.
- Rooms still without database wiring: Bot City, Approvals, Skills, Watchers, and the other placeholders. Projects, approvals, connections, tools, leads, estimates and the music tables exist but no screen uses them yet.
- No pgvector or embeddings. Vector search is a later migration.
- Cross-table workspace consistency (for example, a task's project being in the same workspace) is enforced by RLS on writes through the app role, not by composite foreign keys.
- Not tested on a real Postgres server, only on PGlite (Postgres 19 in WebAssembly). The SQL is plain Postgres, but managed providers may restrict `CREATE ROLE`. Migration 0009 then logs a notice and you create the role with the provider's own tools.
