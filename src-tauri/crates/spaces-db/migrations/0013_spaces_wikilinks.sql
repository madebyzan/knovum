ALTER TABLE spaces_relations
  ADD COLUMN origin TEXT NOT NULL DEFAULT 'asserted'
  CHECK (origin IN ('asserted', 'wikilink'));

CREATE TABLE IF NOT EXISTS spaces_wikilinks (
  id TEXT PRIMARY KEY NOT NULL,
  space_id TEXT NOT NULL,
  source_node_id TEXT NOT NULL,
  target_node_id TEXT,
  target_title TEXT NOT NULL,
  target_title_norm TEXT NOT NULL,
  alias TEXT,
  context_snippet TEXT NOT NULL DEFAULT '',
  occurrence_index INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
  FOREIGN KEY (source_node_id) REFERENCES spaces_nodes(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_spaces_wikilinks_source_node
  ON spaces_wikilinks(source_node_id, space_id);

CREATE INDEX IF NOT EXISTS idx_spaces_wikilinks_source
  ON spaces_wikilinks(space_id, source_node_id, occurrence_index);

CREATE INDEX IF NOT EXISTS idx_spaces_wikilinks_target
  ON spaces_wikilinks(space_id, target_node_id)
  WHERE target_node_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_spaces_wikilinks_unresolved_title
  ON spaces_wikilinks(space_id, target_title_norm)
  WHERE target_node_id IS NULL;
