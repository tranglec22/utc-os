-- 0008 financial records and snapshots.

CREATE TABLE IF NOT EXISTS financial_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('income', 'expense', 'transfer', 'balance', 'invoice')),
  amount_cents BIGINT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  occurred_on DATE NOT NULL,
  category TEXT,
  counterparty TEXT,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'import', 'connection')),
  connection_id UUID REFERENCES connections(id) ON DELETE SET NULL,
  sensitivity TEXT NOT NULL DEFAULT 'vault' CHECK (sensitivity IN ('private', 'vault')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (source <> 'connection' OR connection_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS financial_records_date_idx ON financial_records (workspace_id, occurred_on DESC);

CREATE TABLE IF NOT EXISTS snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('database', 'device-local', 'files', 'full')),
  label TEXT NOT NULL,
  storage_ref TEXT,
  sha256 TEXT CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes BIGINT CHECK (size_bytes IS NULL OR size_bytes >= 0),
  encrypted BOOLEAN NOT NULL DEFAULT true,
  restored_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
