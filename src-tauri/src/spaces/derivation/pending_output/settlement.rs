use serde_json::Value;
use sqlx::{Sqlite, Transaction};

use super::release;
use crate::spaces::db;

/// Settles a reservation as failed. Which field says so was decided when the output was reserved,
/// so no caller has to know it again. A node that is no longer reserved is left alone: it either
/// published content of its own or was already settled.
pub(crate) async fn settle_failed(
    tx: &mut Transaction<'_, Sqlite>,
    node_id: &str,
) -> Result<(), String> {
    let reservation: Option<(String, String)> =
        sqlx::query_as("SELECT space_id,state_field FROM spaces_reserved_outputs WHERE node_id=$1")
            .bind(node_id)
            .fetch_optional(&mut **tx)
            .await
            .map_err(db::sql_error)?;
    let Some((space_id, state_field)) = reservation else {
        return Ok(());
    };
    let now = crate::foundation::clock::unix_time_millis()?;
    // Settled even if the node is in the bin: restoring it must not restore work that is over.
    sqlx::query(
        "UPDATE spaces_nodes SET data=json_set(data,'$.'||$1,'failed'),updated_at=$2 \
         WHERE id=$3 AND space_id=$4",
    )
    .bind(&state_field)
    .bind(now)
    .bind(node_id)
    .bind(&space_id)
    .execute(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    release(tx, node_id).await.map_err(|error| error.message)
}

/// Calls off the Runs that owe content to nodes a person has just deleted, the way deleting a node
/// cancels the enrichment queued for it: work nobody is waiting for stops. The reservations stay,
/// so each is settled when its Run ends — including if the deletion is undone meanwhile.
pub(crate) async fn stop_runs_owing(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    node_ids: &[String],
    now: i64,
) -> Result<(), String> {
    let runs: Vec<String> = sqlx::query_scalar(
        "SELECT DISTINCT run_id FROM spaces_reserved_outputs \
         WHERE space_id=$1 AND node_id IN (SELECT value FROM json_each($2)) ORDER BY run_id",
    )
    .bind(space_id)
    .bind(sqlx::types::Json(node_ids))
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    for run_id in runs {
        crate::spaces::runs::request_cancellation_in_transaction(tx, &run_id, now).await?;
    }
    Ok(())
}

/// Settles outputs whose Run ended without publishing them. A Run can stop at any step, so the
/// reservation is answered by the Run's own outcome rather than by the step that happened to fail:
/// nothing is left waiting on work that is over.
pub(crate) async fn settle_abandoned(pool: &sqlx::SqlitePool) -> Result<(), String> {
    let abandoned: Vec<String> = sqlx::query_scalar(
        "SELECT reserved.node_id FROM spaces_reserved_outputs reserved \
         JOIN spaces_runs run ON run.id=reserved.run_id \
         WHERE run.completed_at IS NOT NULL ORDER BY reserved.created_at,reserved.node_id",
    )
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;
    if abandoned.is_empty() {
        return Ok(());
    }
    let mut tx = db::begin_write(pool).await?;
    for node_id in abandoned {
        settle_failed(&mut tx, &node_id).await?;
    }
    tx.commit().await.map_err(db::sql_error)
}

/// What a reserved output may hold before it publishes: its name, where its asset will live, the
/// size it will be laid out at, and labels a person gave it meanwhile. Everything else it will
/// carry is either established by its own published file or kept of its source by `inheritance`,
/// so a reservation that already carries knowledge has taken it from somewhere it should not.
const RESERVATION_FIELDS: &[&str] = &[
    "kind",
    "title",
    "tags",
    "knowledgeRevision",
    "fileName",
    "assetPath",
    "processingState",
    "intrinsicWidth",
    "intrinsicHeight",
];

pub(crate) fn validate_unpublished_asset(output: &Value) -> Result<&str, String> {
    let output_path = output
        .get("assetPath")
        .and_then(Value::as_str)
        .filter(|path| !path.is_empty())
        .ok_or("Derived output path is unavailable")?;
    let reserved_only = output.as_object().is_some_and(|fields| {
        fields
            .keys()
            .all(|field| RESERVATION_FIELDS.contains(&field.as_str()))
    });
    if output.get("processingState").and_then(Value::as_str) != Some("processing") || !reserved_only
    {
        return Err("Derived output must be an unpublished asset".into());
    }
    Ok(output_path)
}

pub(in crate::spaces::derivation) fn validate_separate_asset(
    output: &Value,
    source_path: &str,
) -> Result<(), String> {
    if validate_unpublished_asset(output)? == source_path {
        return Err("Derived output must use a separate asset path".into());
    }
    Ok(())
}
