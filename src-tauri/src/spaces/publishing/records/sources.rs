use std::collections::HashMap;

use sqlx::{Row, Sqlite, SqlitePool, Transaction};

use super::super::contracts::PublishRecordSource;
use crate::spaces::db;

pub(super) async fn insert_record_sources(
    tx: &mut Transaction<'_, Sqlite>,
    record_id: &str,
    sources: &[PublishRecordSource],
) -> Result<(), String> {
    for source in sources {
        let live_updated_at: Option<i64> = sqlx::query_scalar(
            "SELECT updated_at FROM spaces_nodes WHERE id = $1 AND deleted_at IS NULL",
        )
        .bind(&source.node_id)
        .fetch_optional(&mut **tx)
        .await
        .map_err(db::sql_error)?;
        let snapshot_updated_at = source.source_updated_at.or(live_updated_at);
        sqlx::query(
            "INSERT INTO spaces_publish_record_sources (
                record_id, node_id, sort_order, source_kind, source_title,
                included_evidence, included_assets, included_citations, source_updated_at
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        )
        .bind(record_id)
        .bind(&source.node_id)
        .bind(source.sort_order)
        .bind(&source.source_kind)
        .bind(&source.source_title)
        .bind(i64::from(source.included_evidence))
        .bind(i64::from(source.included_assets))
        .bind(i64::from(source.included_citations))
        .bind(snapshot_updated_at)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
    }
    Ok(())
}

pub(super) async fn load_sources_for_records(
    pool: &SqlitePool,
    record_ids: &[String],
    created_at_by_id: &HashMap<String, i64>,
) -> Result<HashMap<String, (Vec<PublishRecordSource>, bool)>, String> {
    if record_ids.is_empty() {
        return Ok(HashMap::new());
    }
    let source_rows = sqlx::query(
        "SELECT s.record_id, s.node_id, s.sort_order, s.source_kind, s.source_title,
                s.included_evidence, s.included_assets, s.included_citations,
                s.source_updated_at, n.updated_at AS live_node_updated_at
         FROM spaces_publish_record_sources s
         LEFT JOIN spaces_nodes n ON n.id = s.node_id AND n.deleted_at IS NULL
         WHERE s.record_id IN (SELECT value FROM json_each($1))
         ORDER BY s.record_id ASC, s.sort_order ASC",
    )
    .bind(sqlx::types::Json(record_ids))
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let mut grouped: HashMap<String, (Vec<PublishRecordSource>, bool)> = HashMap::new();
    for srow in source_rows {
        let record_id: String = srow.try_get("record_id").map_err(db::sql_error)?;
        let created_at = created_at_by_id.get(&record_id).copied().unwrap_or(0);
        let source_updated_at: Option<i64> = srow.try_get("source_updated_at").unwrap_or(None);
        let live_updated_at: Option<i64> = srow.try_get("live_node_updated_at").unwrap_or(None);
        let baseline = source_updated_at.unwrap_or(created_at);
        let has_source_drift = live_updated_at.is_some_and(|live| live > baseline);
        let entry = grouped.entry(record_id).or_default();
        if has_source_drift {
            entry.1 = true;
        }
        entry.0.push(PublishRecordSource {
            node_id: srow.try_get("node_id").map_err(db::sql_error)?,
            sort_order: srow.try_get("sort_order").map_err(db::sql_error)?,
            source_kind: srow.try_get("source_kind").map_err(db::sql_error)?,
            source_title: srow.try_get("source_title").map_err(db::sql_error)?,
            included_evidence: srow.try_get::<i64, _>("included_evidence").unwrap_or(0) != 0,
            included_assets: srow.try_get::<i64, _>("included_assets").unwrap_or(0) != 0,
            included_citations: srow.try_get::<i64, _>("included_citations").unwrap_or(0) != 0,
            source_updated_at,
            has_source_drift,
        });
    }
    Ok(grouped)
}
