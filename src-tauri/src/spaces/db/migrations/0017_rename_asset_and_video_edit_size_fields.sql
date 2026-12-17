-- Migrate persisted node payload fields in-place so existing workspaces and restored
-- backups upgrade cleanly after renaming:
--   - asset `size` -> `sizeBytes`
--   - file archive `entries[*].size` -> `entries[*].sizeBytes`
--   - `videoEditProject.textTrack.items` -> `videoEditProject.textTrack.overlays`
--   - `videoEditProject.textTrack.overlays[*].style.size` -> `...style.fontSizePx`

UPDATE spaces_nodes
SET data = json_remove(
  json_set(
    data,
    '$.sizeBytes',
    COALESCE(json_extract(data, '$.sizeBytes'), json_extract(data, '$.size'))
  ),
  '$.size'
)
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
          WHEN json_type(value, '$.size') IS NOT NULL THEN json_remove(
            json_set(
              value,
              '$.sizeBytes',
              COALESCE(json_extract(value, '$.sizeBytes'), json_extract(value, '$.size'))
            ),
            '$.size'
          )
          ELSE json(value)
        END
      ),
      '[]'
    )
    FROM json_each(spaces_nodes.data, '$.entries')
  ))
)
WHERE kind = 'file'
  AND json_type(data, '$.entries') = 'array'
  AND EXISTS (
    SELECT 1
    FROM json_each(spaces_nodes.data, '$.entries')
    WHERE json_type(value, '$.size') IS NOT NULL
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
            WHEN json_type(value, '$.style.size') IS NOT NULL THEN json_remove(
              json_set(
                value,
                '$.style.fontSizePx',
                COALESCE(
                  json_extract(value, '$.style.fontSizePx'),
                  json_extract(value, '$.style.size')
                )
              ),
              '$.style.size'
            )
            ELSE json(value)
          END
        ),
        '[]'
      )
      FROM json_each(
        COALESCE(
          json_extract(spaces_nodes.data, '$.videoEditProject.textTrack.overlays'),
          json_extract(spaces_nodes.data, '$.videoEditProject.textTrack.items'),
          '[]'
        )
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
        COALESCE(
          json_extract(spaces_nodes.data, '$.videoEditProject.textTrack.overlays'),
          '[]'
        )
      )
      WHERE json_type(value, '$.style.size') IS NOT NULL
    )
  );
