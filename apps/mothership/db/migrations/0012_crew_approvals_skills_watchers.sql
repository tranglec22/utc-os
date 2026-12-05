-- 0012: what the Bot City, Action Center (approvals), Skills and Watchers rooms need.
--
-- Approvals: the owner signs in with environment variables, not a `users` row, so a decision records the
--   owner's email in `decided_by` (the existing decided_by_user_id stays for a future real users table).
--   Decisions are final, and the app role can only ever create PENDING requests, so nothing can be
--   approved by the act of asking.
-- Skills: device_ref for repeatable "copy from this device".
-- Watchers: a new, workspace-scoped list of what the owner wants watched. `enabled` can only be true if a
--   real run was recorded, the same honesty rule as `connections`. No worker exists yet, so it stays false.

-- ---- approvals ----
ALTER TABLE approvals ADD COLUMN IF NOT EXISTS requested_by_slug TEXT CHECK (requested_by_slug IS NULL OR requested_by_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE approvals ADD COLUMN IF NOT EXISTS decided_by TEXT;
ALTER TABLE approvals ADD COLUMN IF NOT EXISTS device_ref TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS approvals_device_ref_key ON approvals (workspace_id, device_ref) WHERE device_ref IS NOT NULL;

DO $$
DECLARE c TEXT;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'approvals'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%decided_by_user_id%'
  LOOP
    EXECUTE format('ALTER TABLE approvals DROP CONSTRAINT %I', c);
  END LOOP;
END $$;
ALTER TABLE approvals DROP CONSTRAINT IF EXISTS approvals_decision_recorded;
ALTER TABLE approvals ADD CONSTRAINT approvals_decision_recorded CHECK (
  status NOT IN ('approved', 'rejected')
  OR ((decided_by_user_id IS NOT NULL OR decided_by IS NOT NULL) AND decided_at IS NOT NULL)
);

CREATE OR REPLACE FUNCTION ms_approvals_guard() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF current_user = 'mothership_app' AND NEW.status <> 'pending' THEN
      RAISE EXCEPTION 'approvals must start pending; asking is never approving';
    END IF;
  ELSIF OLD.status IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'an approval decision is final';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS approvals_guard ON approvals;
CREATE TRIGGER approvals_guard BEFORE INSERT OR UPDATE ON approvals
  FOR EACH ROW EXECUTE FUNCTION ms_approvals_guard();

-- ---- skills ----
ALTER TABLE skills ADD COLUMN IF NOT EXISTS device_ref TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS skills_device_ref_key ON skills (workspace_id, device_ref) WHERE device_ref IS NOT NULL;

-- ---- watchers ----
CREATE TABLE IF NOT EXISTS watchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN (
    'project_deadline', 'business_lead', 'music_release', 'file_sync', 'subscription_renewal',
    'financial_deadline', 'connection_health', 'system_failure', 'research_update', 'social_publishing', 'custom'
  )),
  name TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  cadence TEXT NOT NULL DEFAULT 'daily' CHECK (cadence IN ('hourly', 'daily', 'weekly', 'on_change')),
  notes TEXT NOT NULL DEFAULT '',
  enabled BOOLEAN NOT NULL DEFAULT false,
  last_run_at TIMESTAMPTZ,
  last_error TEXT,
  device_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Honest status: a watcher cannot be on unless a real run was recorded.
  CHECK (NOT enabled OR last_run_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS watchers_workspace_idx ON watchers (workspace_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS watchers_device_ref_key ON watchers (workspace_id, device_ref) WHERE device_ref IS NOT NULL;

DROP TRIGGER IF EXISTS watchers_touch ON watchers;
CREATE TRIGGER watchers_touch BEFORE UPDATE ON watchers FOR EACH ROW EXECUTE FUNCTION ms_touch_updated_at();

ALTER TABLE watchers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS workspace_isolation ON watchers;
CREATE POLICY workspace_isolation ON watchers
  USING (workspace_id = ms_current_workspace())
  WITH CHECK (workspace_id = ms_current_workspace());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mothership_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON watchers TO mothership_app;
  END IF;
END $$;
