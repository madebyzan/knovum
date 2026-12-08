mod contracts;
#[cfg(test)]
mod tests;
mod validation;

#[cfg(any(test, feature = "contract-codegen"))]
pub use contracts::InkPoint;
pub use contracts::{
    AnnotationKind, AnnotationStyle, CreateNodeAnnotationRequest, DeleteNodeAnnotationRequest,
    InkStroke, ListNodeAnnotationsRequest, NodeAnnotation, UpdateNodeAnnotationRequest,
};

use sqlx::{Row, Sqlite, SqliteConnection, Transaction};
use tauri::{AppHandle, Runtime};

use super::semantic_nodes;
use crate::{foundation::app_error::AppError, spaces::db};

pub(crate) async fn list_for_node(
    connection: &mut SqliteConnection,
    space_id: &str,
    node_id: &str,
    limit: Option<i64>,
) -> Result<Vec<NodeAnnotation>, String> {
    let rows = sqlx::query(
        "SELECT id,space_id,node_id,source_revision,kind,locator,quote,body,style,\
                promoted_node_id,actor_kind,actor_id,created_at,updated_at \
         FROM spaces_node_annotations \
         WHERE space_id=$1 AND node_id=$2 ORDER BY created_at ASC, id ASC LIMIT COALESCE($3, -1)",
    )
    .bind(space_id)
    .bind(node_id)
    .bind(limit.map(|value| value.max(0)))
    .fetch_all(&mut *connection)
    .await
    .map_err(db::sql_error)?;
    rows.into_iter().map(decode_row).collect()
}

pub(crate) async fn count_for_node(
    connection: &mut SqliteConnection,
    space_id: &str,
    node_id: &str,
) -> Result<i64, String> {
    sqlx::query_scalar(
        "SELECT COUNT(*) FROM spaces_node_annotations WHERE space_id=$1 AND node_id=$2",
    )
    .bind(space_id)
    .bind(node_id)
    .fetch_one(&mut *connection)
    .await
    .map_err(db::sql_error)
}

pub(crate) async fn create_in_transaction(
    tx: &mut Transaction<'_, Sqlite>,
    request: &CreateNodeAnnotationRequest,
    now: i64,
) -> Result<NodeAnnotation, String> {
    validation::validate_create(request)?;
    semantic_nodes::require(tx, &request.space_id, &request.node_id, "Annotation node").await?;
    sqlx::query(
        "INSERT INTO spaces_node_annotations(\
            id,space_id,node_id,source_revision,kind,locator,quote,body,style,\
            promoted_node_id,actor_kind,actor_id,created_at,updated_at\
         ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,NULL,'human',NULL,$10,$10)",
    )
    .bind(&request.id)
    .bind(&request.space_id)
    .bind(&request.node_id)
    .bind(&request.source_revision)
    .bind(request.kind.as_str())
    .bind(sqlx::types::Json(&request.locator))
    .bind(&request.quote)
    .bind(&request.body)
    .bind(sqlx::types::Json(&request.style))
    .bind(now)
    .execute(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    Ok(NodeAnnotation {
        id: request.id.clone(),
        space_id: request.space_id.clone(),
        node_id: request.node_id.clone(),
        source_revision: request.source_revision.clone(),
        kind: request.kind,
        locator: request.locator.clone(),
        quote: request.quote.clone(),
        body: request.body.clone(),
        style: request.style.clone(),
        promoted_node_id: None,
        actor_kind: "human".into(),
        actor_id: None,
        created_at: now,
        updated_at: now,
    })
}

pub(crate) async fn update_in_transaction(
    tx: &mut Transaction<'_, Sqlite>,
    request: &UpdateNodeAnnotationRequest,
    now: i64,
) -> Result<NodeAnnotation, String> {
    let row = sqlx::query(
        "SELECT id,space_id,node_id,source_revision,kind,locator,quote,body,style,\
                promoted_node_id,actor_kind,actor_id,created_at,updated_at \
         FROM spaces_node_annotations WHERE space_id=$1 AND id=$2",
    )
    .bind(&request.space_id)
    .bind(&request.annotation_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(db::sql_error)?
    .ok_or("Annotation no longer exists")?;
    let mut annotation = decode_row(row)?;
    validation::validate_update(annotation.kind, request)?;
    if let Some(body) = &request.body {
        annotation.body = body.clone();
    }
    if let Some(style) = &request.style {
        annotation.style = style.clone();
    }
    if let Some(promoted) = &request.promoted_node_id {
        if let Some(target_id) = promoted.as_deref() {
            semantic_nodes::require(tx, &request.space_id, target_id, "Promoted annotation node")
                .await?;
        }
        annotation.promoted_node_id = promoted.clone();
    }
    annotation.updated_at = now;
    sqlx::query(
        "UPDATE spaces_node_annotations \
         SET body=$1,style=$2,promoted_node_id=$3,updated_at=$4 \
         WHERE space_id=$5 AND id=$6",
    )
    .bind(&annotation.body)
    .bind(sqlx::types::Json(&annotation.style))
    .bind(&annotation.promoted_node_id)
    .bind(now)
    .bind(&request.space_id)
    .bind(&request.annotation_id)
    .execute(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    Ok(annotation)
}

pub(crate) async fn delete_in_transaction(
    tx: &mut Transaction<'_, Sqlite>,
    request: &DeleteNodeAnnotationRequest,
) -> Result<(), String> {
    let executed = sqlx::query("DELETE FROM spaces_node_annotations WHERE space_id=$1 AND id=$2")
        .bind(&request.space_id)
        .bind(&request.annotation_id)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
    db::require_one(executed, "Annotation no longer exists")
}

#[tauri::command]
pub async fn list_node_annotations<R: Runtime>(
    app: AppHandle<R>,
    request: ListNodeAnnotationsRequest,
) -> Result<Vec<NodeAnnotation>, AppError> {
    let pool = db::pool(&app).await?;
    let mut connection = pool.acquire().await.map_err(db::sql_error)?;
    Ok(list_for_node(&mut connection, &request.space_id, &request.node_id, None).await?)
}

#[tauri::command]
pub async fn create_node_annotation<R: Runtime>(
    app: AppHandle<R>,
    request: CreateNodeAnnotationRequest,
) -> Result<NodeAnnotation, AppError> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let pool = db::pool(&app).await?;
    let mut tx = db::begin_write(pool).await?;
    let created = create_in_transaction(&mut tx, &request, now).await?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(created)
}

#[tauri::command]
pub async fn update_node_annotation<R: Runtime>(
    app: AppHandle<R>,
    request: UpdateNodeAnnotationRequest,
) -> Result<NodeAnnotation, AppError> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let pool = db::pool(&app).await?;
    let mut tx = db::begin_write(pool).await?;
    let updated = update_in_transaction(&mut tx, &request, now).await?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(updated)
}

#[tauri::command]
pub async fn delete_node_annotation<R: Runtime>(
    app: AppHandle<R>,
    request: DeleteNodeAnnotationRequest,
) -> Result<(), AppError> {
    let pool = db::pool(&app).await?;
    let mut tx = db::begin_write(pool).await?;
    delete_in_transaction(&mut tx, &request).await?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(())
}

fn decode_row(row: sqlx::sqlite::SqliteRow) -> Result<NodeAnnotation, String> {
    let kind_raw: String = row.try_get("kind").map_err(db::sql_error)?;
    let locator_raw: String = row.try_get("locator").map_err(db::sql_error)?;
    let style_raw: String = row.try_get("style").map_err(db::sql_error)?;
    Ok(NodeAnnotation {
        id: row.try_get("id").map_err(db::sql_error)?,
        space_id: row.try_get("space_id").map_err(db::sql_error)?,
        node_id: row.try_get("node_id").map_err(db::sql_error)?,
        source_revision: row.try_get("source_revision").map_err(db::sql_error)?,
        kind: AnnotationKind::parse(&kind_raw)?,
        locator: serde_json::from_str(&locator_raw).map_err(db::json_error)?,
        quote: row.try_get("quote").map_err(db::sql_error)?,
        body: row.try_get("body").map_err(db::sql_error)?,
        style: serde_json::from_str(&style_raw).map_err(db::json_error)?,
        promoted_node_id: row.try_get("promoted_node_id").map_err(db::sql_error)?,
        actor_kind: row.try_get("actor_kind").map_err(db::sql_error)?,
        actor_id: row.try_get("actor_id").map_err(db::sql_error)?,
        created_at: row.try_get("created_at").map_err(db::sql_error)?,
        updated_at: row.try_get("updated_at").map_err(db::sql_error)?,
    })
}
