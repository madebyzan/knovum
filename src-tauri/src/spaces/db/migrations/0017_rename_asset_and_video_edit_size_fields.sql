-- Migrate persisted node payload fields in-place so existing workspaces and restored
-- backups upgrade cleanly after renaming:
--   - asset `size` -> `sizeBytes`
--   - file archive `entries[*].size` -> `entries[*].sizeBytes`
--   - `videoEditProject.textTrack.items` -> `videoEditProject.textTrack.overlays`
--   - `videoEditProject.textTrack.overlays[*].style.size` -> `...style.fontSizePx`

UPDATE spaces_nodes
SET data = CASE
  WHEN json_type(data, '$.size') IN ('integer', 'real') THEN json_remove(
    json_set(
      data,
      '$.sizeBytes',
      CASE
        WHEN json_type(data, '$.sizeBytes') IN ('integer', 'real')
          THEN json_extract(data, '$.sizeBytes')
        ELSE json_extract(data, '$.size')
      END
    ),
    '$.size'
  )
  ELSE json_remove(data, '$.size')
END
WHERE kind IN ('image', 'video', 'audio', 'file', 'code')
  AND json_type(data, '$.size') IS NOT NULL;

UPDATE spaces_nodes
SET data = json_set(
  data,
  '$.entries',
  json((
    SELECT COALESCE(
      json_group_array(
        CASE
          WHEN type = 'object' AND json_type(value, '$.size') IN ('integer', 'real') THEN json_remove(
            json_set(
              value,
              '$.sizeBytes',
              CASE
                WHEN json_type(value, '$.sizeBytes') IN ('integer', 'real')
                  THEN json_extract(value, '$.sizeBytes')
                ELSE json_extract(value, '$.size')
              END
            ),
            '$.size'
          )
          WHEN type = 'object' AND json_type(value, '$.size') IS NOT NULL THEN json_remove(
            value,
            '$.size'
          )
          ELSE CASE
            WHEN type IN ('object', 'array') THEN json(value)
            WHEN type = 'true' THEN json('true')
            WHEN type = 'false' THEN json('false')
            ELSE value
          END
        END
      ),
      '[]'
    )
    FROM json_each(
      CASE
        WHEN json_type(spaces_nodes.data, '$.entries') = 'array'
          THEN json_extract(spaces_nodes.data, '$.entries')
        ELSE '[]'
      END
    )
  ))
)
WHERE kind = 'file'
  AND json_type(data, '$.entries') = 'array'
  AND EXISTS (
    SELECT 1
    FROM json_each(
      CASE
        WHEN json_type(spaces_nodes.data, '$.entries') = 'array'
          THEN json_extract(spaces_nodes.data, '$.entries')
        ELSE '[]'
      END
    )
    WHERE type = 'object' AND json_type(value, '$.size') IS NOT NULL
  );

UPDATE spaces_nodes
SET data = json_remove(
  json_set(
    data,
    '$.videoEditProject.textTrack.overlays',
    json((
      SELECT COALESCE(
        json_group_array(
          CASE
            WHEN type = 'object' AND json_type(value, '$.style.size') IN ('integer', 'real') THEN json_remove(
              json_set(
                value,
                '$.style.fontSizePx',
                CASE
                  WHEN json_type(value, '$.style.fontSizePx') IN ('integer', 'real')
                    THEN json_extract(value, '$.style.fontSizePx')
                  ELSE json_extract(value, '$.style.size')
                END
              ),
              '$.style.size'
            )
            WHEN type = 'object' AND json_type(value, '$.style.size') IS NOT NULL THEN json_remove(
              value,
              '$.style.size'
            )
            ELSE CASE
              WHEN type IN ('object', 'array') THEN json(value)
              WHEN type = 'true' THEN json('true')
              WHEN type = 'false' THEN json('false')
              ELSE value
            END
          END
        ),
        '[]'
      )
      FROM json_each(
        CASE
          WHEN json_type(spaces_nodes.data, '$.videoEditProject.textTrack.overlays') = 'array'
            AND json_array_length(spaces_nodes.data, '$.videoEditProject.textTrack.overlays') > 0
            THEN json_extract(spaces_nodes.data, '$.videoEditProject.textTrack.overlays')
          WHEN json_type(spaces_nodes.data, '$.videoEditProject.textTrack.items') = 'array'
            THEN json_extract(spaces_nodes.data, '$.videoEditProject.textTrack.items')
          ELSE '[]'
        END
      )
    ))
  ),
  '$.videoEditProject.textTrack.items'
)
WHERE kind = 'video'
  AND json_type(data, '$.videoEditProject.textTrack') = 'object'
  AND (
    json_type(data, '$.videoEditProject.textTrack.items') IS NOT NULL
    OR EXISTS (
      SELECT 1
      FROM json_each(
        CASE
          WHEN json_type(spaces_nodes.data, '$.videoEditProject.textTrack.overlays') = 'array'
            THEN json_extract(spaces_nodes.data, '$.videoEditProject.textTrack.overlays')
          ELSE '[]'
        END
      )
      WHERE type = 'object' AND json_type(value, '$.style.size') IS NOT NULL
    )
  );

-- Clear transient undo history so post-upgrade Undo cannot replay legacy `size`/`items` patches.
DELETE FROM spaces_edit_history;
