ALTER TABLE spaces_publish_records ADD COLUMN failure_category TEXT;
ALTER TABLE spaces_publish_records ADD COLUMN diagnostics_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE spaces_publish_records ADD COLUMN screenshot_path TEXT;
ALTER TABLE spaces_publish_records ADD COLUMN content_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE spaces_publish_records ADD COLUMN scheduled_at INTEGER;
