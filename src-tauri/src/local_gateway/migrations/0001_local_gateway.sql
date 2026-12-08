CREATE TABLE IF NOT EXISTS gateway_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  port INTEGER NOT NULL DEFAULT 47821 CHECK (port BETWEEN 1024 AND 65535),
  allowed_extension_ids TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(allowed_extension_ids)),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS gateway_clients (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  surface TEXT NOT NULL CHECK (surface IN ('local_bridge', 'external_mcp')),
  access_level TEXT NOT NULL CHECK (access_level IN ('read_only', 'capture', 'read_write')),
  allowed_space_ids TEXT CHECK (allowed_space_ids IS NULL OR json_valid(allowed_space_ids)),
  token_prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_used_at INTEGER
);

CREATE TABLE IF NOT EXISTS gateway_audit_log (
  id TEXT PRIMARY KEY NOT NULL,
  client_id TEXT,
  client_name TEXT NOT NULL,
  surface TEXT NOT NULL CHECK (surface IN ('local_bridge', 'external_mcp')),
  operation TEXT NOT NULL,
  space_id TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('ok', 'deduplicated', 'denied', 'error')),
  summary TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gateway_audit_created_at ON gateway_audit_log(created_at DESC);
