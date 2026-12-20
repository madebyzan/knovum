CREATE TABLE spaces_node_annotations (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL,
  node_id TEXT NOT NULL,
  source_revision TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('highlight','comment','area','ink')),
  locator TEXT NOT NULL CHECK (json_valid(locator)),
  quote TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  style TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(style)),
  promoted_node_id TEXT,
  actor_kind TEXT NOT NULL DEFAULT 'human' CHECK (actor_kind IN ('human','agent','system')),
  actor_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
  FOREIGN KEY (node_id) REFERENCES spaces_nodes(id) ON DELETE CASCADE,
  FOREIGN KEY (promoted_node_id) REFERENCES spaces_nodes(id) ON DELETE SET NULL
);

CREATE INDEX spaces_node_annotations_node_idx
  ON spaces_node_annotations(space_id, node_id, created_at);

CREATE INDEX spaces_node_annotations_node_fk_idx
  ON spaces_node_annotations(node_id);

CREATE INDEX spaces_node_annotations_promoted_idx
  ON spaces_node_annotations(promoted_node_id, space_id);

CREATE TRIGGER spaces_node_annotations_same_space_insert
BEFORE INSERT ON spaces_node_annotations BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM spaces_nodes WHERE id = NEW.node_id AND space_id = NEW.space_id
  ) THEN RAISE(ABORT, 'annotation node must belong to the same space') END;
  SELECT CASE WHEN NEW.promoted_node_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM spaces_nodes WHERE id = NEW.promoted_node_id AND space_id = NEW.space_id
  ) THEN RAISE(ABORT, 'promoted annotation node must belong to the same space') END;
END;

CREATE TRIGGER spaces_node_annotations_same_space_update
BEFORE UPDATE OF space_id, node_id, promoted_node_id ON spaces_node_annotations BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM spaces_nodes WHERE id = NEW.node_id AND space_id = NEW.space_id
  ) THEN RAISE(ABORT, 'annotation node must belong to the same space') END;
  SELECT CASE WHEN NEW.promoted_node_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM spaces_nodes WHERE id = NEW.promoted_node_id AND space_id = NEW.space_id
  ) THEN RAISE(ABORT, 'promoted annotation node must belong to the same space') END;
END;
