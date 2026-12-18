use super::{
    derived::{generated_chunks, media_chunks},
    InsertNode,
};
use crate::foundation::app_error::AppError;
use crate::spaces::{
    db,
    knowledge::enrichment_plan::intent as enrichment_intent,
    knowledge::{chunk_store, events, validation, wikilinks},
};

pub(in crate::spaces) async fn insert_rows_in_transaction(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    space_id: &str,
    nodes: &[InsertNode],
    now: i64,
) -> Result<(), AppError> {
    insert_rows_with_actor(
        tx,
        space_id,
        nodes,
        events::EventActor::new("human", None),
        now,
    )
    .await
}

pub(in crate::spaces) async fn insert_rows_with_actor(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    space_id: &str,
    nodes: &[InsertNode],
    actor: events::EventActor<'_>,
    now: i64,
) -> Result<(), AppError> {
    for node in nodes {
        insert_single_node(tx, space_id, node, actor, now).await?;
    }
    Ok(())
}

async fn insert_single_node(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    space_id: &str,
    node: &InsertNode,
    actor: events::EventActor<'_>,
    now: i64,
) -> Result<(), AppError> {
    if node.kind == "section" {
        return Err("Section is a structure node and cannot be inserted as content".into());
    }
    let fields = node
        .data
        .as_object()
        .ok_or("Space node data must be an object")?;
    if fields.contains_key("sectionId") || fields.contains_key("locked") {
        return Err("Content payload cannot contain structure fields sectionId or locked".into());
    }
    let object_type_id = validation::validate_node(tx, space_id, &node.kind, &node.data).await?;
    sqlx::query(
        r#"INSERT INTO spaces_nodes (
             id, space_id, kind, object_type_id, initial_x, initial_y, data, created_at, updated_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)"#,
    )
    .bind(&node.id)
    .bind(space_id)
    .bind(&node.kind)
    .bind(object_type_id)
    .bind(node.initial_x)
    .bind(node.initial_y)
    .bind(sqlx::types::Json(&node.data))
    .bind(now)
    .execute(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    events::append(
        tx,
        events::KnowledgeEvent::new(
            space_id,
            events::EventEntity::new("node", &node.id),
            "created",
            actor,
            &serde_json::json!({"kind": node.kind}),
            now,
        ),
    )
    .await?;
    if node.kind == "object" {
        events::append_object_status_transition(
            tx,
            space_id,
            &node.id,
            &serde_json::json!({}),
            &node.data,
            actor,
            now,
        )
        .await?;
    }
    chunk_store::replace(tx, space_id, &node.id, "source", &node.source_chunks, now).await?;
    let derived = generated_chunks(&node.data)?;
    chunk_store::replace(tx, space_id, &node.id, "derived", &derived, now).await?;
    let media = media_chunks(&node.data)?;
    chunk_store::replace(tx, space_id, &node.id, "media", &media, now).await?;
    wikilinks::sync::sync_for_node(tx, space_id, &node.id, &node.kind, &node.data, now).await?;
    if let Some(title) = node
        .data
        .get("title")
        .and_then(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        wikilinks::sync::reconcile_unresolved_for_titles(tx, space_id, &[title.to_owned()], now)
            .await?;
    }
    enrichment_intent::synchronize_for_node(tx, space_id, &node.id, &node.data, now).await?;
    Ok(())
}
