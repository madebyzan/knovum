use std::collections::BTreeSet;

use serde_json::Value;
use tauri::AppHandle;

pub(crate) mod structure;

pub(crate) use knovum_spaces_knowledge::projection::{
    find_relation_path, list_contents, list_knowledge_events, list_nodes, list_object_types,
    list_provenance, list_relations, load_node, load_node_chunks, load_node_record,
    load_single_node_membership, search_knowledge, ChunkReadFilter, ContentsPage, NodeListFilter,
    SearchFilter, SearchOutputMode,
};
pub(crate) use structure::load_structure_overview;

pub(crate) async fn embed_search_query(
    app: &AppHandle,
    query: &str,
    space_ids: &[&str],
) -> Option<Vec<f32>> {
    let runtime = crate::spaces::knowledge::runtime(app);
    knovum_spaces_knowledge::projection::embed_search_query(&runtime, query, space_ids).await
}

pub(crate) async fn search_knowledge_hybrid(
    app: &AppHandle,
    space_id: &str,
    filter: &SearchFilter,
) -> Result<Value, String> {
    let runtime = crate::spaces::knowledge::runtime(app);
    knovum_spaces_knowledge::projection::search_knowledge_hybrid(&runtime, space_id, filter).await
}

pub(crate) async fn search_knowledge_hybrid_with_vector(
    app: &AppHandle,
    space_id: &str,
    filter: &SearchFilter,
    precomputed_vector: Option<&[f32]>,
) -> Result<Value, String> {
    let runtime = crate::spaces::knowledge::runtime(app);
    knovum_spaces_knowledge::projection::search_knowledge_hybrid_with_vector(
        &runtime,
        space_id,
        filter,
        precomputed_vector,
    )
    .await
}

pub(crate) async fn require_active_space(app: &AppHandle, space_id: &str) -> Result<(), String> {
    let pool = crate::spaces::db::pool(app).await?;
    knovum_spaces_knowledge::projection::require_active_space(pool, space_id).await
}

pub(crate) async fn list_allowed_spaces(
    app: &AppHandle,
    allowed_space_ids: Option<&BTreeSet<String>>,
) -> Result<Value, String> {
    let pool = crate::spaces::db::pool(app).await?;
    knovum_spaces_knowledge::projection::list_allowed_spaces(pool, allowed_space_ids).await
}

pub(crate) async fn list_spaces(
    app: &AppHandle,
    space_scope: Option<&str>,
) -> Result<Value, String> {
    let pool = crate::spaces::db::pool(app).await?;
    knovum_spaces_knowledge::projection::list_spaces(pool, space_scope).await
}

#[cfg(test)]
pub(crate) use knovum_spaces_knowledge::projection::contents;
#[cfg(test)]
mod tests;
