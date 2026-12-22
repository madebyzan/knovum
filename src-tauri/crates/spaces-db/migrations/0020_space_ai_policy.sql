CREATE TABLE IF NOT EXISTS spaces_ai_policies (
  space_id TEXT PRIMARY KEY NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  privacy_tier TEXT NOT NULL DEFAULT 'standard' CHECK (privacy_tier IN ('standard', 'local_only')),
  purpose_targets_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(purpose_targets_json)),
  updated_at INTEGER NOT NULL
);
