-- 0003 agents, agent profiles, conversations, messages.

CREATE TABLE IF NOT EXISTS agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('master', 'core', 'specialist')),
  status TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('offline', 'available', 'busy', 'paused', 'retired')),
  reports_to_agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, slug)
);

CREATE TABLE IF NOT EXISTS agent_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL UNIQUE REFERENCES agents(id) ON DELETE CASCADE,
  role_title TEXT NOT NULL,
  department_label TEXT,
  summary TEXT,
  voice_profile TEXT,
  activation_phrase TEXT,
  portrait_status TEXT NOT NULL DEFAULT 'stand-in' CHECK (portrait_status IN ('confirmed', 'pending-cody', 'stand-in')),
  portrait_ref TEXT,
  persona JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title TEXT,
  primary_agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
  channel TEXT NOT NULL DEFAULT 'app' CHECK (channel IN ('app', 'voice', 'inbox', 'workflow')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversations_workspace_idx ON conversations (workspace_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  author_type TEXT NOT NULL CHECK (author_type IN ('owner', 'agent', 'system', 'tool')),
  author_agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
  content TEXT NOT NULL,
  provider TEXT,
  model TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'stored' CHECK (delivery_status IN ('stored', 'pending', 'delivered', 'failed')),
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Never simulate an AI connection: an agent reply must name the real provider and model that produced it.
  CONSTRAINT agent_messages_name_provider CHECK (
    author_type <> 'agent' OR (author_agent_id IS NOT NULL AND provider IS NOT NULL AND model IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS messages_conversation_idx ON messages (conversation_id, created_at);
