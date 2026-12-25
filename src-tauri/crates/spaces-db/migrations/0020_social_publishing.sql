CREATE TABLE IF NOT EXISTS spaces_publish_records (
    id TEXT PRIMARY KEY NOT NULL,
    space_id TEXT NOT NULL,
    platform_id TEXT NOT NULL,
    delivery_channel TEXT NOT NULL,
    status TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    digest TEXT NOT NULL DEFAULT '',
    body_markdown TEXT NOT NULL DEFAULT '',
    body_html TEXT NOT NULL DEFAULT '',
    payload_json TEXT NOT NULL,
    external_url TEXT,
    error_message TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    published_at INTEGER,
    FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_spaces_publish_records_space_created
    ON spaces_publish_records (space_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_spaces_publish_records_platform
    ON spaces_publish_records (space_id, platform_id, created_at DESC);

CREATE TABLE IF NOT EXISTS spaces_publish_record_sources (
    record_id TEXT NOT NULL,
    node_id TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    source_kind TEXT NOT NULL,
    source_title TEXT NOT NULL DEFAULT '',
    included_evidence INTEGER NOT NULL DEFAULT 0,
    included_assets INTEGER NOT NULL DEFAULT 0,
    included_citations INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (record_id, node_id),
    FOREIGN KEY (record_id) REFERENCES spaces_publish_records(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_spaces_publish_record_sources_node
    ON spaces_publish_record_sources (node_id, record_id);
