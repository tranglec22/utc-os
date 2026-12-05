-- 0010 room documents: one JSON document per (workspace, key) for rooms whose data
-- is a small personal document rather than rows (Today focus, habits, goals, and the
-- other UTC.OS shell backup keys). Keys mirror the shell's on-device keys on purpose,
-- so shell backup import and export round-trip without loss.
-- Workspace-scoped with row-level security like every other app table (see 0009).

CREATE TABLE IF NOT EXISTS room_documents (
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  key TEXT NOT NULL CHECK (key ~ '^[A-Za-z][A-Za-z0-9]{0,63}$'),
  value JSONB NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  source TEXT NOT NULL DEFAULT 'app' CHECK (source IN ('app', 'shell-backup-import', 'device-copy')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, key)
);

DROP TRIGGER IF EXISTS room_documents_touch ON room_documents;
CREATE TRIGGER room_documents_touch BEFORE UPDATE ON room_documents
  FOR EACH ROW EXECUTE FUNCTION ms_touch_updated_at();

ALTER TABLE room_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS workspace_isolation ON room_documents;
CREATE POLICY workspace_isolation ON room_documents
  USING (workspace_id = ms_current_workspace())
  WITH CHECK (workspace_id = ms_current_workspace());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mothership_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON room_documents TO mothership_app;
  END IF;
END $$;
