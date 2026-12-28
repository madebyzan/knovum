CREATE TABLE IF NOT EXISTS spaces_publish_records (
    id TEXT PRIMARY KEY NOT NULL,
    space_id TEXT NOT NULL,
    platform_id TEXT NOT NULL,
    delivery_channel TEXT NOT NULL,
    status TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    payload_json TEXT NOT NULL,
    external_url TEXT,
    error_message TEXT,
    failure_category TEXT,
    diagnostics_json TEXT NOT NULL DEFAULT '[]',
    screenshot_path TEXT,
    content_hash TEXT NOT NULL DEFAULT '',
    scheduled_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    published_at INTEGER,
    FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_spaces_publish_records_space_created
    ON spaces_publish_records (space_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_spaces_publish_records_platform
    ON spaces_publish_records (space_id, platform_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_spaces_publish_records_created
    ON spaces_publish_records (created_at DESC);

CREATE TABLE IF NOT EXISTS spaces_publish_record_sources (
    record_id TEXT NOT NULL,
    node_id TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    source_kind TEXT NOT NULL,
    source_title TEXT NOT NULL DEFAULT '',
    included_evidence INTEGER NOT NULL DEFAULT 0,
    included_assets INTEGER NOT NULL DEFAULT 0,
    included_citations INTEGER NOT NULL DEFAULT 0,
    source_updated_at INTEGER,
    PRIMARY KEY (record_id, node_id),
    FOREIGN KEY (record_id) REFERENCES spaces_publish_records(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_spaces_publish_record_sources_node
    ON spaces_publish_record_sources (node_id, record_id);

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
