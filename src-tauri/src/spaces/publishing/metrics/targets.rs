use serde::Deserialize;
use sqlx::{Row, SqlitePool};

use super::super::contracts::{PublishDeliveryChannel, PublishDispatchStatus, PublishPostMode};
use super::super::platform::SocialPlatformId;
use super::super::queue::job::MetricsSyncTarget;
use crate::spaces::db;

const MAX_MATCH_SNIPPET_CHARS: usize = 160;
const MIN_MATCH_SNIPPET_CHARS: usize = 24;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PayloadMatchSnippet {
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    post_mode: Option<PublishPostMode>,
    #[serde(default)]
    plain_text: Option<String>,
    #[serde(default)]
    thread_items: Option<Vec<PayloadThreadSnippet>>,
}

#[derive(Deserialize)]
struct PayloadThreadSnippet {
    #[serde(default)]
    text: Option<String>,
}

fn has_alphanumeric_content(line: &str) -> bool {
    line.split_whitespace()
        .filter(|tok| {
            !tok.starts_with('#') && !tok.starts_with("http://") && !tok.starts_with("https://")
        })
        .any(|tok| tok.chars().any(char::is_alphanumeric))
}

fn extract_match_snippet(raw: &str) -> Option<String> {
    let mut parts: Vec<&str> = Vec::new();
    let mut total_chars = 0usize;
    for line in raw.lines().map(str::trim).filter(|line| !line.is_empty()) {
        if parts.is_empty() && !has_alphanumeric_content(line) {
            continue;
        }
        parts.push(line);
        total_chars += line.chars().count();
        if total_chars >= MIN_MATCH_SNIPPET_CHARS {
            break;
        }
    }
    if parts.is_empty() {
        return None;
    }
    let joined = parts.join(" ");
    Some(joined.chars().take(MAX_MATCH_SNIPPET_CHARS).collect())
}

pub(crate) fn resolve_sync_match_text(
    platform_id: SocialPlatformId,
    stored_title: &str,
    payload_json: &str,
) -> String {
    let stored = stored_title.trim();
    let body_first_platform = matches!(
        platform_id,
        SocialPlatformId::X | SocialPlatformId::Instagram | SocialPlatformId::Linkedin
    );
    if !body_first_platform && !stored.is_empty() {
        return stored.to_owned();
    }

    let snippet = if payload_json.trim().is_empty() {
        None
    } else {
        serde_json::from_str::<PayloadMatchSnippet>(payload_json).ok()
    };
    let payload_title = snippet
        .as_ref()
        .and_then(|s| s.title.as_deref())
        .map(str::trim)
        .filter(|t| !t.is_empty());
    let effective_title = if !stored.is_empty() {
        Some(stored)
    } else {
        payload_title
    };
    let thread_first = snippet
        .as_ref()
        .and_then(|s| s.thread_items.as_deref())
        .and_then(|items| items.first())
        .and_then(|seg| seg.text.as_deref())
        .and_then(extract_match_snippet);
    let body_first = snippet
        .as_ref()
        .and_then(|s| s.plain_text.as_deref())
        .and_then(extract_match_snippet);
    let is_article = snippet
        .as_ref()
        .and_then(|s| s.post_mode)
        .is_some_and(|mode| mode == PublishPostMode::Article);

    match platform_id {
        SocialPlatformId::X if !is_article => thread_first
            .or(body_first)
            .or_else(|| effective_title.map(str::to_owned))
            .unwrap_or_default(),
        SocialPlatformId::Instagram | SocialPlatformId::Linkedin => body_first
            .or_else(|| effective_title.map(str::to_owned))
            .unwrap_or_default(),
        _ => effective_title
            .map(str::to_owned)
            .or(body_first)
            .or(thread_first)
            .unwrap_or_default(),
    }
}

fn row_to_sync_target(row: &sqlx::sqlite::SqliteRow) -> Result<Option<MetricsSyncTarget>, String> {
    let platform_raw: String = row.try_get("platform_id").map_err(db::sql_error)?;
    let Ok(platform_id) = SocialPlatformId::parse(&platform_raw) else {
        return Ok(None);
    };
    let status_raw: String = row.try_get("status").map_err(db::sql_error)?;
    let Ok(status) = PublishDispatchStatus::parse(&status_raw) else {
        return Ok(None);
    };
    let stored_title: String = row.try_get("title").unwrap_or_default();
    let payload_json: String = row.try_get("payload_json").unwrap_or_default();
    Ok(Some(MetricsSyncTarget {
        record_id: row.try_get("id").map_err(db::sql_error)?,
        space_id: row.try_get("space_id").map_err(db::sql_error)?,
        platform_id,
        title: resolve_sync_match_text(platform_id, &stored_title, &payload_json),
        external_url: row.try_get("external_url").unwrap_or(None),
        status: status.as_str().to_owned(),
        created_at: row.try_get("created_at").map_err(db::sql_error)?,
        scheduled_at: row.try_get("scheduled_at").unwrap_or(None),
    }))
}

pub(crate) async fn select_sync_targets(
    pool: &SqlitePool,
    space_id: Option<&str>,
    record_ids: Option<&[String]>,
) -> Result<Vec<MetricsSyncTarget>, String> {
    let rows = if let Some(ids) = record_ids {
        if ids.is_empty() {
            return Ok(Vec::new());
        }
        sqlx::query(
            "SELECT id, space_id, platform_id, title,
                    CASE WHEN platform_id IN ('x','instagram','linkedin') OR trim(title) = ''
                         THEN payload_json ELSE '' END AS payload_json,
                    external_url, status, created_at, scheduled_at
             FROM spaces_publish_records
             WHERE ($1 IS NULL OR space_id = $1)
               AND id IN (SELECT value FROM json_each($2))
               AND status IN ('published', 'scheduled', 'ready_to_publish', 'partial_filled')
             ORDER BY created_at DESC",
        )
        .bind(space_id)
        .bind(sqlx::types::Json(ids))
        .fetch_all(pool)
        .await
        .map_err(db::sql_error)?
    } else {
        sqlx::query(
            "SELECT id, space_id, platform_id, title,
                    CASE WHEN platform_id IN ('x','instagram','linkedin') OR trim(title) = ''
                         THEN payload_json ELSE '' END AS payload_json,
                    external_url, status, created_at, scheduled_at
             FROM spaces_publish_records
             WHERE ($1 IS NULL OR space_id = $1)
               AND status IN ('published', 'scheduled', 'ready_to_publish', 'partial_filled')
             ORDER BY created_at DESC
             LIMIT 120",
        )
        .bind(space_id)
        .fetch_all(pool)
        .await
        .map_err(db::sql_error)?
    };

    let mut targets = Vec::with_capacity(rows.len());
    for row in rows {
        if let Some(target) = row_to_sync_target(&row)? {
            targets.push(target);
        }
    }
    Ok(targets)
}

pub(crate) async fn select_awaiting_targets(
    pool: &SqlitePool,
    since_ms: i64,
    now_ms: i64,
) -> Result<Vec<(PublishDeliveryChannel, MetricsSyncTarget)>, String> {
    let rows = sqlx::query(
        "SELECT id, space_id, platform_id, delivery_channel, title,
                CASE WHEN platform_id IN ('x','instagram','linkedin') OR trim(title) = ''
                     THEN payload_json ELSE '' END AS payload_json,
                external_url, status, created_at, scheduled_at
         FROM spaces_publish_records
         WHERE (
             updated_at >= $1
             AND (
               status IN ('ready_to_publish', 'partial_filled')
               OR (
                 status = 'published'
                 AND platform_id != 'wechat_channels'
                 AND (external_url IS NULL OR trim(external_url) = '')
               )
             )
           )
           OR (
             status = 'scheduled'
             AND scheduled_at IS NOT NULL
             AND scheduled_at BETWEEN $1 AND $2
           )
         ORDER BY COALESCE(scheduled_at, updated_at) DESC
         LIMIT 40",
    )
    .bind(since_ms)
    .bind(now_ms)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let mut targets = Vec::with_capacity(rows.len());
    for row in rows {
        let channel_raw: String = row.try_get("delivery_channel").map_err(db::sql_error)?;
        let Ok(channel) = PublishDeliveryChannel::parse(&channel_raw) else {
            continue;
        };
        if let Some(target) = row_to_sync_target(&row)? {
            targets.push((channel, target));
        }
    }
    Ok(targets)
}

pub(crate) async fn next_scheduled_awaiting_at(
    pool: &SqlitePool,
    now_ms: i64,
) -> Result<Option<i64>, String> {
    sqlx::query_scalar(
        "SELECT MIN(scheduled_at)
         FROM spaces_publish_records
         WHERE status = 'scheduled'
           AND scheduled_at IS NOT NULL
           AND scheduled_at > $1",
    )
    .bind(now_ms)
    .fetch_one(pool)
    .await
    .map_err(db::sql_error)
}
