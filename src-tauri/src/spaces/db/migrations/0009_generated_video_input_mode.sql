ALTER TABLE spaces_generated_videos
ADD COLUMN input_mode TEXT NOT NULL DEFAULT 'text-to-video'
CHECK (input_mode IN (
  'text-to-video',
  'image-to-video',
  'first-last-frame',
  'reference-images'
));

-- V1 recorded unordered source lists. Recover only proven information, never infer frame order.
UPDATE spaces_generated_videos
SET input_mode = CASE (
  SELECT COUNT(*)
  FROM spaces_knowledge_derivation_inputs AS input
  WHERE input.derivation_id = spaces_generated_videos.derivation_id
    AND json_extract(input.source_snapshot, '$.kind') = 'image'
)
  WHEN 0 THEN 'text-to-video'
  WHEN 1 THEN 'image-to-video'
  ELSE 'reference-images'
END;
