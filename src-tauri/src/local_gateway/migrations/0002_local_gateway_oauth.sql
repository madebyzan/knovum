ALTER TABLE gateway_clients
  ADD COLUMN auth_method TEXT NOT NULL DEFAULT 'static_token'
  CHECK (auth_method IN ('static_token', 'oauth'));

ALTER TABLE gateway_clients
  ADD COLUMN oauth_client_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_gateway_clients_oauth_client_id
  ON gateway_clients(oauth_client_id)
  WHERE oauth_client_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS gateway_oauth_registrations (
  oauth_client_id TEXT PRIMARY KEY NOT NULL,
  client_name TEXT NOT NULL,
  redirect_uris TEXT NOT NULL CHECK (json_valid(redirect_uris)),
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS gateway_oauth_tokens (
  id TEXT PRIMARY KEY NOT NULL,
  family_id TEXT NOT NULL,
  gateway_client_id TEXT NOT NULL
    REFERENCES gateway_clients(id) ON DELETE CASCADE,
  access_token_hash TEXT NOT NULL UNIQUE,
  access_expires_at INTEGER NOT NULL,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  refresh_expires_at INTEGER NOT NULL,
  rotated_at INTEGER,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gateway_oauth_tokens_client
  ON gateway_oauth_tokens(gateway_client_id);

CREATE INDEX IF NOT EXISTS idx_gateway_oauth_tokens_family
  ON gateway_oauth_tokens(family_id);
