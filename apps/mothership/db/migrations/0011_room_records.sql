-- 0011 room records: small additions so the Agent Board, Mission Control, Workflows and Files
-- rooms can use the existing tables.
--  * assignee_slug / lead_agent_slug: which crew member (by roster id, e.g. 'kara'). The `agents`
--    table is not seeded yet, so the foreign-key columns stay empty and the roster id is kept as text.
--  * device_ref: the id a record had on the owner's device, so "copy from this device" can be repeated
--    without creating duplicates. Unique per workspace.
-- Also lets the migration owner SET ROLE mothership_app (needed on hosted Postgres).

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS assignee_slug TEXT CHECK (assignee_slug IS NULL OR assignee_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS device_ref TEXT;
ALTER TABLE missions ADD COLUMN IF NOT EXISTS lead_agent_slug TEXT CHECK (lead_agent_slug IS NULL OR lead_agent_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE missions ADD COLUMN IF NOT EXISTS device_ref TEXT;
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS device_ref TEXT;
ALTER TABLE files ADD COLUMN IF NOT EXISTS device_ref TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS tasks_device_ref_key ON tasks (workspace_id, device_ref) WHERE device_ref IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS missions_device_ref_key ON missions (workspace_id, device_ref) WHERE device_ref IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS workflows_device_ref_key ON workflows (workspace_id, device_ref) WHERE device_ref IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS files_device_ref_key ON files (workspace_id, device_ref) WHERE device_ref IS NOT NULL;

-- Hosted Postgres (for example Neon) does not give the migration user SET on a role it created.
-- Grant it when possible; otherwise say what to run by hand. Never fails the migration.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mothership_app')
     AND NOT pg_has_role(current_user, 'mothership_app', 'USAGE') THEN
    BEGIN
      EXECUTE format('GRANT mothership_app TO %I', current_user);
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not grant mothership_app to %. Run: GRANT mothership_app TO <app user>;', current_user;
    END;
  END IF;
END $$;
