-- Remove retired Mini-NLE `videoEditProject` payload field from existing video nodes
-- so upgraded workspaces stay valid under strict Space node payload validation.
UPDATE spaces_nodes
SET data = json_remove(data, '$.videoEditProject')
WHERE kind = 'video'
  AND json_type(data, '$.videoEditProject') IS NOT NULL;
