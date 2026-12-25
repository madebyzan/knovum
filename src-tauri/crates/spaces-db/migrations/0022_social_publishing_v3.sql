ALTER TABLE spaces_publish_record_sources ADD COLUMN source_updated_at INTEGER;

CREATE INDEX IF NOT EXISTS idx_spaces_publish_records_created
    ON spaces_publish_records (created_at DESC);

CREATE TABLE IF NOT EXISTS spaces_publish_metrics_daily (
    record_id TEXT NOT NULL,
    day TEXT NOT NULL,
    views INTEGER,
    likes INTEGER,
    comments INTEGER,
    favorites INTEGER,
    shares INTEGER,
    extra_json TEXT NOT NULL DEFAULT '{}',
    collected_at INTEGER NOT NULL,
    PRIMARY KEY (record_id, day),
    FOREIGN KEY (record_id) REFERENCES spaces_publish_records(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_spaces_publish_metrics_daily_record_day
    ON spaces_publish_metrics_daily (record_id, day DESC);

CREATE TABLE IF NOT EXISTS spaces_publish_metrics_samples (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    record_id TEXT NOT NULL,
    views INTEGER,
    likes INTEGER,
    comments INTEGER,
    favorites INTEGER,
    shares INTEGER,
    collected_at INTEGER NOT NULL,
    FOREIGN KEY (record_id) REFERENCES spaces_publish_records(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_spaces_publish_metrics_samples_record_ts
    ON spaces_publish_metrics_samples (record_id, collected_at DESC);
