CREATE TABLE mcp_client_access_settings (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  port INTEGER NOT NULL CHECK (port BETWEEN 1024 AND 65535)
) STRICT;

CREATE TABLE mcp_clients (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  redirect_uris TEXT NOT NULL CHECK (json_valid(redirect_uris) AND json_type(redirect_uris) = 'array'),
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE mcp_client_authorizations (
  id TEXT PRIMARY KEY NOT NULL,
  client_id TEXT NOT NULL REFERENCES mcp_clients(id) ON DELETE CASCADE,
  space_id TEXT NOT NULL,
  can_write INTEGER NOT NULL CHECK (can_write IN (0, 1)),
  resource TEXT NOT NULL,
  run_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL
) STRICT;

CREATE INDEX mcp_client_authorizations_client ON mcp_client_authorizations(client_id);

CREATE TABLE mcp_client_tokens (
  token_hash TEXT PRIMARY KEY NOT NULL,
  authorization_id TEXT NOT NULL REFERENCES mcp_client_authorizations(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('access', 'refresh')),
  grant_id TEXT,
  expires_at INTEGER NOT NULL,
  CHECK ((kind = 'access') = (grant_id IS NOT NULL))
) STRICT;

CREATE INDEX mcp_client_tokens_authorization ON mcp_client_tokens(authorization_id);
