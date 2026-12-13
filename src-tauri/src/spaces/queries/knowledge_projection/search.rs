use schemars::JsonSchema;
use serde::Deserialize;
use serde_json::Value;
use sqlx::SqliteConnection;
use tauri::AppHandle;

use super::search_fusion::{
    finalize_search_output, fuse_matches, matches_role, project_semantic_match,
};
use super::search_lexical::{
    build_validated_plan, non_empty, resolve_scope_node_ids, search_lexical_passages,
    search_lexical_passages_scoped,
};
use crate::{
    ai::capabilities::embedding,
    spaces::{db, knowledge::retrieval},
};

pub(super) const MAX_EXCERPT_CHARS: usize = 280;

#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, JsonSchema, PartialEq)]
#[serde(rename_all = "snake_case")]
pub(crate) enum SearchOutputMode {
    /// Returns individual matched passages with excerpts, locators, and cite ids.
    #[default]
    Passages,
    /// Aggregates hits per node (hit count + top excerpt) for low-token Space-wide surveys.
    Nodes,
}

pub(crate) struct SearchFilter {
    pub(crate) query: String,
    pub(crate) limit: i64,
    pub(crate) node_ids: Option<Vec<String>>,
    pub(crate) roles: Option<Vec<String>>,
    pub(crate) kind: Option<String>,
    pub(crate) tag: Option<String>,
    pub(crate) section_id: Option<String>,
    pub(crate) mode: SearchOutputMode,
}

pub(crate) async fn search_knowledge(
    connection: &mut SqliteConnection,
    space_id: &str,
    filter: &SearchFilter,
) -> Result<Value, String> {
    let limit = filter.limit.clamp(1, 100);
    let candidate_limit = candidate_limit(limit, filter.mode);
    let passages = search_lexical_passages(connection, space_id, filter, candidate_limit).await?;
    Ok(finalize_search_output(
        passages,
        limit as usize,
        filter.mode,
    ))
}

/// Computes the local query embedding once for callers searching across multiple Spaces.
pub(crate) async fn embed_search_query(
    app: &AppHandle,
    query: &str,
    space_ids: &[&str],
) -> Option<Vec<f32>> {
    let trimmed = query.trim();
    if trimmed.is_empty() || space_ids.is_empty() {
        return None;
    }
    let pool = db::pool(app).await.ok()?;
    let mut active_space = None;
    for space_id in space_ids {
        if retrieval::generation::find_active(pool, space_id, embedding::EMBEDDING_SPEC_ID)
            .await
            .ok()
            .flatten()
            .is_some()
        {
            active_space = Some(*space_id);
            break;
        }
    }
    let first_indexed = active_space?;
    let cancel = tokio_util::sync::CancellationToken::new();
    match retrieval::search::embed_query(app, trimmed, first_indexed, &cancel).await {
        Ok(vector) => Some(vector),
        Err(error) => {
            log::warn!(
                "Shared hybrid search query embedding failed, falling back to lexical: {error}"
            );
            None
        }
    }
}

/// Runs lexical search and, when an active semantic index and local embedding model are already
/// ready for `space_id`, fuses semantic matches via reciprocal rank fusion.
pub(crate) async fn search_knowledge_hybrid(
    app: &AppHandle,
    space_id: &str,
    filter: &SearchFilter,
) -> Result<Value, String> {
    search_knowledge_hybrid_with_vector(app, space_id, filter, None).await
}

pub(crate) async fn search_knowledge_hybrid_with_vector(
    app: &AppHandle,
    space_id: &str,
    filter: &SearchFilter,
    precomputed_vector: Option<&[f32]>,
) -> Result<Value, String> {
    let limit = filter.limit.clamp(1, 100);
    let candidate_limit = candidate_limit(limit, filter.mode);
    let plan = build_validated_plan(&filter.query)?;
    let pool = db::pool(app).await?;
    let mut reader = pool.acquire().await.map_err(db::sql_error)?;
    let resolved_node_ids = resolve_scope_node_ids(&mut reader, space_id, filter).await?;
    if resolved_node_ids.as_ref().is_some_and(Vec::is_empty) {
        return Ok(Value::Array(Vec::new()));
    }
    let lexical = search_lexical_passages_scoped(
        &mut reader,
        space_id,
        filter,
        &plan,
        resolved_node_ids.as_deref(),
        candidate_limit,
    )
    .await?;
    drop(reader);

    let active_generation =
        retrieval::generation::find_active(pool, space_id, embedding::EMBEDDING_SPEC_ID).await?;
    if active_generation.is_none() {
        return Ok(finalize_search_output(lexical, limit as usize, filter.mode));
    }
    let owned_vector;
    let vector = if let Some(shared) = precomputed_vector {
        shared
    } else {
        let cancel = tokio_util::sync::CancellationToken::new();
        owned_vector = match retrieval::search::embed_query(
            app,
            filter.query.trim(),
            space_id,
            &cancel,
        )
        .await
        {
            Ok(vector) => vector,
            Err(error) => {
                log::warn!(
                    "MCP hybrid search query embedding failed for space {space_id}, returning lexical matches: {error}"
                );
                return Ok(finalize_search_output(lexical, limit as usize, filter.mode));
            }
        };
        &owned_vector
    };
    let node_ids = non_empty(resolved_node_ids.as_deref());
    let semantic_raw = match retrieval::search::search_semantic_vector(
        app,
        space_id,
        vector,
        node_ids,
        None,
        candidate_limit,
    )
    .await
    {
        Ok(matches) => matches,
        Err(error) => {
            log::warn!(
                "MCP hybrid search vector query failed for space {space_id}, returning lexical matches: {error}"
            );
            return Ok(finalize_search_output(lexical, limit as usize, filter.mode));
        }
    };
    let roles = non_empty(filter.roles.as_deref());
    let semantic = semantic_raw
        .into_iter()
        .filter(|item| matches_role(item, roles))
        .map(|item| project_semantic_match(item, &plan.terms))
        .collect::<Vec<_>>();
    let fused = if semantic.is_empty() {
        lexical
    } else {
        fuse_matches(lexical, semantic, candidate_limit as usize)
    };
    Ok(finalize_search_output(fused, limit as usize, filter.mode))
}

fn candidate_limit(limit: i64, mode: SearchOutputMode) -> i64 {
    match mode {
        SearchOutputMode::Passages => limit,
        SearchOutputMode::Nodes => (limit.saturating_mul(4)).clamp(40, 200),
    }
}
