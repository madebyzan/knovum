-- Carry forward historical action invocation records and persisted authorization grants
-- after renaming `list-space-resources` -> `list-nodes` and `search-knowledge` -> `search-nodes`.
UPDATE spaces_action_invocations
SET action_id = CASE action_id
  WHEN 'list-space-resources' THEN 'list-nodes'
  WHEN 'search-knowledge' THEN 'search-nodes'
  ELSE action_id
END
WHERE action_id IN (
  'list-space-resources',
  'search-knowledge'
);

UPDATE spaces_authorization_grants
SET action_ids = (
  SELECT COALESCE(json_group_array(mapped_id), '[]')
  FROM (
    SELECT DISTINCT CASE value
      WHEN 'list-space-resources' THEN 'list-nodes'
      WHEN 'search-knowledge' THEN 'search-nodes'
      ELSE value
    END AS mapped_id
    FROM json_each(spaces_authorization_grants.action_ids)
  )
)
WHERE EXISTS (
  SELECT 1
  FROM json_each(spaces_authorization_grants.action_ids)
  WHERE value IN ('list-space-resources', 'search-knowledge')
);
