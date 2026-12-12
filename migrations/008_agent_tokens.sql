CREATE TABLE agent_tokens (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE,
  legacy INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  last_used_at TEXT,
  calls INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE agent_token_names (
  token_id TEXT NOT NULL REFERENCES agent_tokens(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  norm TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'allowed', 'denied')),
  first_seen TEXT NOT NULL,
  decided_at TEXT,
  PRIMARY KEY (token_id, norm)
);
