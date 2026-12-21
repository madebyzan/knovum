-- Speech Studio productions belong to their source node and move with it across Spaces
-- once idle, matching how derivations, knowledge chunks, annotations, and wikilinks follow
-- moved nodes. Source node identity and node kind remain immutable while productions exist.

DROP TRIGGER IF EXISTS spaces_speech_project_source_immutable;
DROP TRIGGER IF EXISTS spaces_speech_source_space_immutable;
DROP TRIGGER IF EXISTS spaces_speech_source_kind_immutable;
DROP TRIGGER IF EXISTS spaces_speech_productions_space_follow;

CREATE TRIGGER spaces_speech_project_source_immutable
BEFORE UPDATE OF space_id, source_node_id, project_type ON spaces_speech_projects
WHEN NEW.source_node_id <> OLD.source_node_id
  OR NEW.project_type <> OLD.project_type
  OR (
    NEW.space_id <> OLD.space_id
    AND NOT EXISTS (
      SELECT 1 FROM spaces_nodes n
      WHERE n.id = NEW.source_node_id AND n.space_id = NEW.space_id
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'Speech project source identity is immutable');
END;

CREATE TRIGGER spaces_speech_source_kind_immutable
BEFORE UPDATE OF kind ON spaces_nodes
WHEN NEW.kind <> OLD.kind
  AND EXISTS (SELECT 1 FROM spaces_speech_projects WHERE source_node_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'A speech source node cannot change its type while it owns productions');
END;

CREATE TRIGGER spaces_speech_productions_space_follow
AFTER UPDATE OF space_id ON spaces_nodes
WHEN OLD.space_id <> NEW.space_id
BEGIN
  UPDATE spaces_speech_projects
  SET space_id = NEW.space_id, updated_at = MAX(updated_at, NEW.updated_at)
  WHERE source_node_id = NEW.id AND space_id <> NEW.space_id;

  UPDATE spaces_speech_source_separations
  SET space_id = NEW.space_id
  WHERE source_node_id = NEW.id AND space_id <> NEW.space_id;

  UPDATE spaces_speech_asset_publications
  SET space_id = NEW.space_id
  WHERE scope_kind = 'space'
    AND space_id <> NEW.space_id
    AND (
      (owner_kind IN ('project_output', 'chapter_checkpoint') AND owner_id IN (
        SELECT r.id FROM spaces_speech_project_revisions r
        JOIN spaces_speech_projects p ON p.id = r.project_id
        WHERE p.source_node_id = NEW.id
      ))
      OR (owner_kind = 'segment_render' AND owner_id IN (
        SELECT o.id FROM spaces_speech_renders o
        JOIN spaces_speech_segments s ON s.id = o.segment_id
        JOIN spaces_speech_project_revisions r ON r.id = s.project_revision_id
        JOIN spaces_speech_projects p ON p.id = r.project_id
        WHERE p.source_node_id = NEW.id
      ))
      OR (owner_kind = 'source_separation' AND owner_id IN (
        SELECT sep.id FROM spaces_speech_source_separations sep
        WHERE sep.source_node_id = NEW.id
      ))
    );
END;
