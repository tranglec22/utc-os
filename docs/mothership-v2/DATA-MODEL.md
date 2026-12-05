# Data model v2 (spec section 46)

Added Saturday, December 5, 2026 (America/New_York). Experimental branch only.

**Not applied to any server.** The migrations have run only on in-memory and local-folder PGlite (Postgres compiled to WebAssembly) on the development box. No production, staging, Supabase, Neon, or Render database was touched.

## Files

- Migrations: `apps/mothership/db/migrations/0001_…` to `0009_…` (plain PostgreSQL 13+ SQL)
- Runner: `apps/mothership/src/lib/db/migrate.ts` — each file runs in its own transaction and is recorded in `schema_migrations` with a SHA-256 checksum. Editing an applied file is refused.
- Dev command: `npm run db:migrate` — applies to a local PGlite folder (`.data/pglite-dev`, gitignored). It cannot connect to a remote database. `npm run db:migrate -- --dry-run` lists pending files.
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

## Not done yet

- Not applied to any real database. Choosing and creating one (Neon, Supabase, Render Postgres, or other) is Cody's decision.
- No app code reads or writes these tables yet. Rooms still use on-device storage.
- No pgvector or embeddings. Vector search is a later migration.
- Cross-table workspace consistency (for example, a task's project being in the same workspace) is enforced by RLS on writes through the app role, not by composite foreign keys.
- Not tested on a real Postgres server, only on PGlite (Postgres 19 in WebAssembly). The SQL is plain Postgres, but managed providers may restrict `CREATE ROLE`. Migration 0009 then logs a notice and you create the role with the provider's own tools.
