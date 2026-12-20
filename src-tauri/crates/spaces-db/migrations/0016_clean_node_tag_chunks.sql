-- Normalize node tags in spaces_knowledge_chunks.text from raw JSON array strings
-- (e.g. '["pose","POSE-ATLAS"]') to clean space-separated plain text so FTS snippets
-- and semantic embeddings receive clean tag tokens without JSON punctuation.

DROP TRIGGER IF EXISTS spaces_node_chunk_insert;
DROP TRIGGER IF EXISTS spaces_node_chunk_update;

CREATE TRIGGER spaces_node_chunk_insert AFTER INSERT ON spaces_nodes
WHEN new.deleted_at IS NULL AND new.kind NOT IN ('credential','portal','text') BEGIN
  INSERT INTO spaces_knowledge_chunks(
    id, space_id, node_id, origin, kind, source_revision, text, locator, metadata, created_at, updated_at
  ) VALUES (
    'node:' || new.id, new.space_id, new.id, 'node', 'node',
    COALESCE(json_extract(new.data, '$.knowledgeRevision'), 'node:' || new.updated_at),
    substr(trim(
      COALESCE(json_extract(new.data, '$.title'), '') || ' ' ||
      COALESCE(json_extract(new.data, '$.summary'), '') || ' ' ||
      COALESCE(json_extract(new.data, '$.url'), '') || ' ' ||
      COALESCE(json_extract(new.data, '$.siteName'), '') || ' ' ||
      COALESCE(json_extract(new.data, '$.description'), '') || ' ' ||
      COALESCE(json_extract(new.data, '$.fileName'), '') || ' ' ||
      COALESCE(
        (
          SELECT group_concat(value, ' ')
          FROM json_each(
            CASE
              WHEN json_type(new.data, '$.tags') = 'array' THEN json_extract(new.data, '$.tags')
              ELSE '[]'
            END
          )
          WHERE type = 'text' AND trim(value) <> ''
        ),
        ''
      )
    ), 1, 12000),
    json_object(
      'sourceRevision', COALESCE(json_extract(new.data, '$.knowledgeRevision'), 'node:' || new.updated_at),
      'location', json_object('kind', 'node')
    ),
    '{}', new.created_at, new.updated_at
  );
END;

CREATE TRIGGER spaces_node_chunk_update AFTER UPDATE OF data, space_id, deleted_at ON spaces_nodes
WHEN new.deleted_at IS NULL AND new.kind NOT IN ('credential','portal','text') BEGIN
  INSERT INTO spaces_knowledge_chunks(
    id, space_id, node_id, origin, kind, source_revision, text, locator, metadata, created_at, updated_at
  ) VALUES (
    'node:' || new.id, new.space_id, new.id, 'node', 'node',
    COALESCE(json_extract(new.data, '$.knowledgeRevision'), 'node:' || new.updated_at),
    substr(trim(
      COALESCE(json_extract(new.data, '$.title'), '') || ' ' ||
      COALESCE(json_extract(new.data, '$.summary'), '') || ' ' ||
      COALESCE(json_extract(new.data, '$.url'), '') || ' ' ||
      COALESCE(json_extract(new.data, '$.siteName'), '') || ' ' ||
      COALESCE(json_extract(new.data, '$.description'), '') || ' ' ||
      COALESCE(json_extract(new.data, '$.fileName'), '') || ' ' ||
      COALESCE(
        (
          SELECT group_concat(value, ' ')
          FROM json_each(
            CASE
              WHEN json_type(new.data, '$.tags') = 'array' THEN json_extract(new.data, '$.tags')
              ELSE '[]'
            END
          )
          WHERE type = 'text' AND trim(value) <> ''
        ),
        ''
      )
    ), 1, 12000),
    json_object(
      'sourceRevision', COALESCE(json_extract(new.data, '$.knowledgeRevision'), 'node:' || new.updated_at),
      'location', json_object('kind', 'node')
    ),
    '{}', new.created_at, new.updated_at
  ) ON CONFLICT(id) DO UPDATE SET
    space_id = excluded.space_id, kind = excluded.kind, source_revision = excluded.source_revision,
    text = excluded.text, locator = excluded.locator, updated_at = excluded.updated_at;
END;

UPDATE spaces_knowledge_chunks
SET text = substr(trim(
  COALESCE(json_extract(n.data, '$.title'), '') || ' ' ||
  COALESCE(json_extract(n.data, '$.summary'), '') || ' ' ||
  COALESCE(json_extract(n.data, '$.url'), '') || ' ' ||
  COALESCE(json_extract(n.data, '$.siteName'), '') || ' ' ||
  COALESCE(json_extract(n.data, '$.description'), '') || ' ' ||
  COALESCE(json_extract(n.data, '$.fileName'), '') || ' ' ||
  COALESCE(
    (
      SELECT group_concat(value, ' ')
      FROM json_each(json_extract(n.data, '$.tags'))
      WHERE type = 'text' AND trim(value) <> ''
    ),
    ''
  )
), 1, 12000)
FROM spaces_nodes n
WHERE spaces_knowledge_chunks.origin = 'node'
  AND spaces_knowledge_chunks.node_id = n.id
  AND n.deleted_at IS NULL
  AND json_type(n.data, '$.tags') = 'array';
