-- 0013: the YouTube Release Queue.
--
-- A plan, not a publisher. These tables hold a list of videos, when each is meant to go out, and the
-- owner's decision on each batch of four. Nothing here uploads anything:
--   * visibility can only be private or unlisted (public is impossible at the database level);
--   * a batch can only be waiting, approved or rejected. There is no "uploaded" or "published" state to be in;
--   * a decision is final and records the owner's email and time;
--   * once a batch is decided, the app role cannot change or delete the videos in it.
-- Video files are never stored. `file_label` holds a file NAME only, never a folder path, and the queue
-- reads its list from a private manifest outside the repository.

CREATE TABLE IF NOT EXISTS release_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  track_no INTEGER CHECK (track_no IS NULL OR track_no > 0),
  track_title TEXT NOT NULL CHECK (length(track_title) BETWEEN 1 AND 200),
  video_title TEXT NOT NULL CHECK (length(video_title) BETWEEN 1 AND 100),
  title_custom BOOLEAN NOT NULL DEFAULT false,
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 5000),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'unlisted')),
  treatment TEXT NOT NULL DEFAULT 'visualizer' CHECK (treatment IN ('visualizer', 'snippet', 'full')),
  destination TEXT NOT NULL DEFAULT 'youtube' CHECK (destination IN ('youtube', 'youtube_shorts')),
  clip_seconds INTEGER CHECK (clip_seconds IS NULL OR clip_seconds BETWEEN 15 AND 30),
  file_label TEXT NOT NULL DEFAULT '' CHECK (length(file_label) <= 255 AND file_label !~ '[/\\]'),
  ready BOOLEAN NOT NULL DEFAULT false,
  skipped BOOLEAN NOT NULL DEFAULT false,
  position INTEGER NOT NULL,
  scheduled_at TIMESTAMPTZ,
  batch_no INTEGER CHECK (batch_no IS NULL OR batch_no > 0),
  device_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- A snippet is a vertical short for YouTube Shorts, and only a snippet is.
  CONSTRAINT release_items_shorts_match CHECK ((treatment = 'snippet') = (destination = 'youtube_shorts')),
  CONSTRAINT release_items_clip_only_snippet CHECK (clip_seconds IS NULL OR treatment = 'snippet'),
  CONSTRAINT release_items_skipped_unscheduled CHECK (NOT skipped OR (scheduled_at IS NULL AND batch_no IS NULL)),
  CONSTRAINT release_items_batch_needs_date CHECK (batch_no IS NULL OR scheduled_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS release_items_order_idx ON release_items (workspace_id, position);
CREATE UNIQUE INDEX IF NOT EXISTS release_items_track_key ON release_items (workspace_id, track_no) WHERE track_no IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS release_items_device_ref_key ON release_items (workspace_id, device_ref) WHERE device_ref IS NOT NULL;

CREATE TABLE IF NOT EXISTS release_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  batch_no INTEGER NOT NULL CHECK (batch_no > 0),
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'approved', 'rejected')),
  decided_by TEXT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, batch_no),
  CONSTRAINT release_batches_decision_recorded CHECK (status = 'waiting' OR (decided_by IS NOT NULL AND decided_at IS NOT NULL))
);

CREATE OR REPLACE FUNCTION ms_release_batches_guard() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF current_user <> 'mothership_app' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'waiting' THEN
      RAISE EXCEPTION 'a release batch must start waiting; asking is never approving';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status <> 'waiting' THEN
    RAISE EXCEPTION 'a release batch decision is final and the batch is kept';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF NEW.status = 'approved' THEN
    -- Backstop for the app check: only a batch of scheduled, ready videos can be approved.
    IF NOT EXISTS (SELECT 1 FROM release_items WHERE workspace_id = NEW.workspace_id AND batch_no = NEW.batch_no AND NOT skipped)
       OR EXISTS (SELECT 1 FROM release_items WHERE workspace_id = NEW.workspace_id AND batch_no = NEW.batch_no AND NOT skipped AND (NOT ready OR scheduled_at IS NULL)) THEN
      RAISE EXCEPTION 'this batch has videos that are not ready, so it cannot be approved';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS release_batches_guard ON release_batches;
CREATE TRIGGER release_batches_guard BEFORE INSERT OR UPDATE OR DELETE ON release_batches
  FOR EACH ROW EXECUTE FUNCTION ms_release_batches_guard();

CREATE OR REPLACE FUNCTION ms_release_items_guard() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'mothership_app' AND OLD.batch_no IS NOT NULL AND EXISTS (
       SELECT 1 FROM release_batches
       WHERE workspace_id = OLD.workspace_id AND batch_no = OLD.batch_no AND status <> 'waiting') THEN
    RAISE EXCEPTION 'this video is in a decided batch and is locked';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS release_items_guard ON release_items;
CREATE TRIGGER release_items_guard BEFORE UPDATE OR DELETE ON release_items
  FOR EACH ROW EXECUTE FUNCTION ms_release_items_guard();

DROP TRIGGER IF EXISTS release_items_touch ON release_items;
CREATE TRIGGER release_items_touch BEFORE UPDATE ON release_items FOR EACH ROW EXECUTE FUNCTION ms_touch_updated_at();
DROP TRIGGER IF EXISTS release_batches_touch ON release_batches;
CREATE TRIGGER release_batches_touch BEFORE UPDATE ON release_batches FOR EACH ROW EXECUTE FUNCTION ms_touch_updated_at();

ALTER TABLE release_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS workspace_isolation ON release_items;
CREATE POLICY workspace_isolation ON release_items
  USING (workspace_id = ms_current_workspace())
  WITH CHECK (workspace_id = ms_current_workspace());
ALTER TABLE release_batches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS workspace_isolation ON release_batches;
CREATE POLICY workspace_isolation ON release_batches
  USING (workspace_id = ms_current_workspace())
  WITH CHECK (workspace_id = ms_current_workspace());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mothership_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON release_items, release_batches TO mothership_app;
  END IF;
END $$;
