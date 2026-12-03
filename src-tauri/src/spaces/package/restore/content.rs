use sqlx::{Sqlite, Transaction};

use super::contracts::{PackageChunk, RestorePackageRequest};
use crate::spaces::db;
use crate::spaces::knowledge::chunk_store;

pub(super) async fn insert_chunks(
    tx: &mut Transaction<'_, Sqlite>,
    request: &RestorePackageRequest,
) -> Result<(), String> {
    let node_ids = request
        .chunks
        .iter()
        .map(|row| row.node_id.as_str())
        .collect::<std::collections::BTreeSet<_>>()
        .into_iter()
        .collect::<Vec<_>>();
    let revisions = chunk_store::load_revision_contracts(tx, &request.space.id, &node_ids).await?;
    for row in request.chunks.iter().filter(|row| row.origin != "derived") {
        insert_packaged_chunk(tx, request, row, &revisions).await?;
    }
    // Derived chunks are partitioned by owning node once, so each node reads its own rows only.
    let mut derived_by_node: std::collections::HashMap<&str, Vec<&PackageChunk>> =
        std::collections::HashMap::new();
    for row in request.chunks.iter().filter(|row| row.origin == "derived") {
        derived_by_node
            .entry(row.node_id.as_str())
            .or_default()
            .push(row);
    }
    for node in &request.nodes {
        let packaged = derived_by_node
            .get(node.id.as_str())
            .map(Vec::as_slice)
            .unwrap_or_default();
        let generated = crate::spaces::knowledge::indexing::node::derived_chunks(&node.data)?;
        if !packaged.is_empty() {
            super::derived_chunks::validate_packaged_derived(packaged, &generated)?;
            for row in packaged.iter().copied() {
                insert_packaged_chunk(tx, request, row, &revisions).await?;
            }
            continue;
        }
        if generated.is_empty() {
            continue;
        }
        let revision = node
            .data
            .get("knowledgeRevision")
            .and_then(serde_json::Value::as_str)
            .ok_or_else(|| "Package semantic node is missing knowledgeRevision".to_string())?;
        let seeds = generated.into_iter().map(Into::into).collect::<Vec<_>>();
        chunk_store::replace_with_expected(
            tx,
            &request.space.id,
            &node.id,
            "derived",
            &seeds,
            revision,
            node.updated_at,
        )
        .await?;
    }
    Ok(())
}

async fn insert_packaged_chunk(
    tx: &mut Transaction<'_, Sqlite>,
    request: &RestorePackageRequest,
    row: &PackageChunk,
    chunk_revision_by_node_id: &std::collections::HashMap<String, chunk_store::NodeChunkRevisions>,
) -> Result<(), String> {
    if row.origin == "node" {
        return Err("Package must not contain canonical node chunks".into());
    }
    let contract = chunk_revision_by_node_id
        .get(&row.node_id)
        .ok_or_else(|| "Package Knowledge chunk node is unavailable in this Space".to_string())?;
    let expected_revision = contract.expected(&row.origin)?;
    if row.source_revision != expected_revision {
        return Err(
            "Package Knowledge chunk revision does not match the owning node revision".into(),
        );
    }
    chunk_store::validate_values(
        &row.origin,
        &row.kind,
        &row.text,
        &row.locator,
        Some(&row.metadata),
        expected_revision,
    )?;
    sqlx::query(
        "INSERT INTO spaces_knowledge_chunks(id,space_id,node_id,origin,kind,source_revision,text,locator,metadata,created_at,updated_at) \
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
    ).bind(&row.id).bind(&request.space.id).bind(&row.node_id).bind(&row.origin).bind(&row.kind)
        .bind(&row.source_revision).bind(&row.text).bind(sqlx::types::Json(&row.locator)).bind(sqlx::types::Json(&row.metadata)).bind(row.created_at).bind(row.updated_at)
        .execute(&mut **tx).await.map_err(db::sql_error)?;
    Ok(())
}
