-- Carry forward persisted derivation and invocation records after unifying
-- `generate-visualization` into `generate-image`, consolidating text-document
-- derivations (`draft-document`, `draft-script`, `summarize-meeting`, `draft-social-post`)
-- into `generate-document`, unifying `create-note` / `create-markdown` into `create-node`,
-- and renaming `list-space-contents` to `list-space-resources`.
UPDATE spaces_knowledge_derivations
SET action_kind = CASE action_kind
  WHEN 'generate-visualization' THEN 'generate-image'
  WHEN 'draft-document' THEN 'generate-document'
  WHEN 'draft-script' THEN 'generate-document'
  WHEN 'summarize-meeting' THEN 'generate-document'
  WHEN 'draft-social-post' THEN 'generate-document'
  ELSE action_kind
END
WHERE action_kind IN (
  'generate-visualization',
  'draft-document',
  'draft-script',
  'summarize-meeting',
  'draft-social-post'
);

UPDATE spaces_action_invocations
SET action_id = CASE action_id
  WHEN 'generate-visualization' THEN 'generate-image'
  WHEN 'draft-document' THEN 'generate-document'
  WHEN 'draft-script' THEN 'generate-document'
  WHEN 'summarize-meeting' THEN 'generate-document'
  WHEN 'draft-social-post' THEN 'generate-document'
  WHEN 'create-note' THEN 'create-node'
  WHEN 'create-markdown' THEN 'create-node'
  WHEN 'list-space-contents' THEN 'list-space-resources'
  ELSE action_id
END
WHERE action_id IN (
  'generate-visualization',
  'draft-document',
  'draft-script',
  'summarize-meeting',
  'draft-social-post',
  'create-note',
  'create-markdown',
  'list-space-contents'
);
