-- 0009 workspace-level authorization.
-- Row-level security scopes every workspace-owned table to app.workspace_id.
-- The app connects through the mothership_app role. The table owner (used by migrations and
-- the existing legacy server) is not forced through RLS, so legacy behavior is unchanged.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mothership_app') THEN
    CREATE ROLE mothership_app NOLOGIN;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Could not create role mothership_app; create it with your provider tools.';
END $$;

DO $$
DECLARE
  t TEXT;
  scoped TEXT[] := ARRAY[
    'memories', 'ingestion_inbox', 'agent_events', 'vault_entries',
    'agents', 'agent_profiles', 'conversations', 'messages',
    'files', 'knowledge_items', 'graph_nodes', 'graph_relationships',
    'projects', 'missions', 'tasks', 'skills', 'connections', 'tools',
    'workflows', 'workflow_runs', 'approvals',
    'customers', 'leads', 'estimates',
    'albums', 'songs', 'album_tracks', 'audio_versions', 'artwork', 'releases', 'social_campaigns',
    'financial_records', 'snapshots', 'audit_records'
  ];
  has_role BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mothership_app');
BEGIN
  FOREACH t IN ARRAY scoped LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS workspace_isolation ON %I', t);
    EXECUTE format(
      'CREATE POLICY workspace_isolation ON %I USING (workspace_id = ms_current_workspace()) WITH CHECK (workspace_id = ms_current_workspace())',
      t
    );
    IF has_role THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO mothership_app', t);
    END IF;
  END LOOP;

  IF has_role THEN
    -- Audit log: the app may only append and read.
    REVOKE UPDATE, DELETE ON audit_records FROM mothership_app;
    -- Owner and workspace directory are read-only to the app role.
    GRANT SELECT ON workspaces, users, workspace_members TO mothership_app;
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO mothership_app;
  END IF;
END $$;
