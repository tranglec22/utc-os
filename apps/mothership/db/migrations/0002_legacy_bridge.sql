-- 0002 legacy bridge: reuse the existing server/db/schema.sql tables instead of duplicating them.
-- On a fresh database these CREATE ... IF NOT EXISTS statements make the same legacy shapes.
-- On the existing database they are no-ops, and we only ADD a workspace_id column, backfill it,
-- and keep old writers working with a trigger. No legacy column is dropped or renamed.

CREATE TABLE IF NOT EXISTS memories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  bucket TEXT NOT NULL DEFAULT 'inbox',
  workspace TEXT NOT NULL DEFAULT 'All work',
  source TEXT NOT NULL DEFAULT 'unknown',
  sensitivity TEXT NOT NULL DEFAULT 'private' CHECK (sensitivity IN ('public-safe','private','vault')),
  confidence NUMERIC(4,3) NOT NULL DEFAULT 1.0 CHECK (confidence >= 0 AND confidence <= 1),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived','superseded')),
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS memory_versions (
  id BIGSERIAL PRIMARY KEY,
  memory_id UUID NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  version_no INTEGER NOT NULL,
  snapshot JSONB NOT NULL,
  changed_by TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(memory_id, version_no)
);

CREATE TABLE IF NOT EXISTS ingestion_inbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type TEXT NOT NULL,
  source_ref TEXT,
  payload JSONB NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','processed','rejected')),
  bastion_state TEXT NOT NULL DEFAULT 'unreviewed' CHECK (bastion_state IN ('unreviewed','approved','flagged','rejected')),
  notes TEXT
);

CREATE TABLE IF NOT EXISTS agent_events (
  id BIGSERIAL PRIMARY KEY,
  agent_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vault_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  secret_ciphertext BYTEA NOT NULL,
  workspace TEXT NOT NULL DEFAULT 'All work',
  source TEXT NOT NULL DEFAULT 'manual',
  created_by TEXT NOT NULL DEFAULT 'user',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS memories_search_idx
  ON memories USING gin (to_tsvector('english', coalesce(title,'') || ' ' || coalesce(detail,'')));
CREATE INDEX IF NOT EXISTS memories_workspace_idx ON memories(workspace);
CREATE INDEX IF NOT EXISTS memories_status_idx ON memories(status);
CREATE INDEX IF NOT EXISTS ingestion_status_idx ON ingestion_inbox(status, bastion_state);
CREATE INDEX IF NOT EXISTS vault_entries_workspace_idx ON vault_entries(workspace) WHERE deleted_at IS NULL;

-- Resolve a legacy text workspace name to a workspaces row, creating one if needed.
CREATE OR REPLACE FUNCTION ms_workspace_for_name(ws_name TEXT) RETURNS UUID
LANGUAGE plpgsql AS $$
DECLARE
  resolved UUID;
  clean_name TEXT := coalesce(nullif(trim(ws_name), ''), 'All work');
BEGIN
  SELECT id INTO resolved FROM workspaces WHERE name = clean_name;
  IF resolved IS NULL THEN
    INSERT INTO workspaces (slug, name) VALUES (ms_slugify(clean_name), clean_name)
    ON CONFLICT (slug) DO UPDATE SET slug = EXCLUDED.slug
    RETURNING id INTO resolved;
  END IF;
  RETURN resolved;
END $$;

-- Keeps the legacy server (which doesn't know workspace_id) working after the column becomes NOT NULL.
CREATE OR REPLACE FUNCTION ms_fill_workspace_id() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.workspace_id IS NULL THEN
    -- Scoped app sessions use their own workspace; legacy writers map by the text name.
    NEW.workspace_id := coalesce(ms_current_workspace(), ms_workspace_for_name(to_jsonb(NEW) ->> 'workspace'));
  END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['memories', 'ingestion_inbox', 'agent_events', 'vault_entries'] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES workspaces(id)', t);
    -- Backfill existing rows (legacy text name if the table has one, else the default workspace).
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = t AND column_name = 'workspace') THEN
      EXECUTE format('UPDATE %I SET workspace_id = ms_workspace_for_name(workspace) WHERE workspace_id IS NULL', t);
    ELSE
      EXECUTE format('UPDATE %I SET workspace_id = %L WHERE workspace_id IS NULL', t, '00000000-0000-4000-8000-000000000001');
    END IF;
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_fill_workspace_id', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION ms_fill_workspace_id()', t || '_fill_workspace_id', t);
    EXECUTE format('ALTER TABLE %I ALTER COLUMN workspace_id SET NOT NULL', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (workspace_id)', t || '_workspace_id_idx', t);
  END LOOP;
END $$;

-- v2 columns on the legacy event log, which serves as the spec "Events" entity.
ALTER TABLE agent_events ADD COLUMN IF NOT EXISTS actor_type TEXT NOT NULL DEFAULT 'agent'
  CHECK (actor_type IN ('owner', 'agent', 'system', 'workflow', 'watcher'));
ALTER TABLE agent_events ADD COLUMN IF NOT EXISTS subject_type TEXT;
ALTER TABLE agent_events ADD COLUMN IF NOT EXISTS subject_id TEXT;
CREATE INDEX IF NOT EXISTS agent_events_workspace_time_idx ON agent_events (workspace_id, created_at DESC);
