use std::collections::{hash_map::Entry, HashMap};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Runtime};

use crate::spaces::db;
use knovum_ai::capabilities::embedding;

use super::global_search;
use super::lexical;
use super::search::{embed_query, search_semantic_vector};
use knovum_vector_index::KnowledgeVectorIndex;

const MATCH_LIMIT: usize = 80;
const RRF_K: f64 = 61.0;

pub(crate) fn rrf_rank_score(index: usize) -> f64 {
    1.0 / (RRF_K + index as f64)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct HybridSearchRequest {
    pub space_id: Option<String>,
    pub query: String,
    pub semantic: bool,
    pub node_ids: Option<Vec<String>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HybridSearchResponse {
    pub matches: Vec<Value>,
    pub semantic: &'static str,
}

pub async fn search<R: Runtime>(
    app: &AppHandle<R>,
    request: HybridSearchRequest,
    cancellation: &tokio_util::sync::CancellationToken,
) -> Result<HybridSearchResponse, String> {
    let query = request.query.trim();
    if cancellation.is_cancelled() {
        return Err("knowledge-search-cancelled".into());
    }
    if query.is_empty() {
        return Ok(HybridSearchResponse {
            matches: Vec::new(),
            semantic: "empty",
        });
    }

    let lexical_future = async {
        match request.space_id.as_deref() {
            Some(space_id) => {
                lexical::search_space_query(app, space_id, query, request.node_ids.clone()).await
            }
            None => lexical::search_global_query(app, query).await,
        }
    };
    if !request.semantic {
        let lexical = lexical_future.await?;
        return Ok(HybridSearchResponse {
            matches: lexical,
            semantic: "disabled",
        });
    }
    let owner_id = request.space_id.as_deref().unwrap_or("global");
    let (lexical, vector) = tokio::try_join!(
        lexical_future,
        embed_query(app, query, owner_id, cancellation)
    )?;
    let semantic = match request.space_id.as_deref() {
        Some(space_id) => {
            search_semantic_vector(
                app,
                space_id,
                &vector,
                request.node_ids.as_deref(),
                None,
                MATCH_LIMIT as i64,
            )
            .await?
        }
        None => {
            let pool = db::pool(app).await?;
            let index = KnowledgeVectorIndex::connect_cached(
                &crate::foundation::tauri_paths::TauriAppPaths(app),
            )
            .await?;
            global_search::search(
                pool,
                &index,
                &vector,
                embedding::EMBEDDING_SPEC_ID,
                MATCH_LIMIT as i64,
            )
            .await?
        }
    };
    if cancellation.is_cancelled() {
        return Err("knowledge-search-cancelled".into());
    }
    let semantic_state = if semantic.is_empty() {
        "empty"
    } else {
        "ready"
    };

    Ok(HybridSearchResponse {
        matches: reciprocal_rank_fusion(lexical, semantic),
        semantic: semantic_state,
    })
}

pub(super) fn reciprocal_rank_fusion(lexical: Vec<Value>, semantic: Vec<Value>) -> Vec<Value> {
    let mut ranked: HashMap<String, (Value, f64)> = HashMap::new();
    add_ranked(&mut ranked, lexical, "lexicalScore");
    add_ranked(&mut ranked, semantic, "semanticScore");
    let mut values = ranked.into_values().collect::<Vec<_>>();
    values.sort_by(|left, right| right.1.total_cmp(&left.1));
    values
        .into_iter()
        .take(MATCH_LIMIT)
        .map(|(mut value, score)| {
            if let Some(object) = value.as_object_mut() {
                object.insert("score".to_owned(), Value::from(score));
            }
            value
        })
        .collect()
}

fn add_ranked(target: &mut HashMap<String, (Value, f64)>, values: Vec<Value>, score_field: &str) {
    for (index, mut value) in values.into_iter().enumerate() {
        let Some(chunk_id) = value
            .get("chunkId")
            .and_then(Value::as_str)
            .map(str::to_owned)
        else {
            continue;
        };
        let Some(original_score) = value.get("score").and_then(Value::as_f64) else {
            log::warn!("retrieval result for chunk {chunk_id} is missing a valid score");
            continue;
        };
        let rank_score = rrf_rank_score(index);
        match target.entry(chunk_id) {
            Entry::Occupied(mut entry) => {
                let (stored, total) = entry.get_mut();
                *total += rank_score;
                insert_score(stored, score_field, original_score);
            }
            Entry::Vacant(entry) => {
                insert_score(&mut value, score_field, original_score);
                entry.insert((value, rank_score));
            }
        }
    }
}

fn insert_score(target: &mut Value, score_field: &str, score: f64) {
    if let Some(object) = target.as_object_mut() {
        object.insert(score_field.to_owned(), Value::from(score));
    }
}
