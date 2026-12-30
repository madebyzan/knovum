use crate::foundation::app_error::AppError;
use tauri::{AppHandle, Runtime};

use crate::spaces::knowledge::retrieval::{self, index_state::KnowledgeIndexState};

/// What a search can reach in this Space today, and what indexing it would still have to do.
#[tauri::command]
pub async fn get_knowledge_index_state<R: Runtime>(
    app: AppHandle<R>,
    space_id: String,
) -> Result<KnowledgeIndexState, AppError> {
    let runtime = crate::spaces::knowledge::runtime(&app);
    Ok(retrieval::index_state::read(&runtime, &space_id).await?)
}

#[tauri::command]
pub async fn search_knowledge_hybrid<R: Runtime>(
    app: AppHandle<R>,
    job_id: String,
    request: retrieval::hybrid::HybridSearchRequest,
) -> Result<retrieval::hybrid::HybridSearchResponse, AppError> {
    let (cancellation, _lease) = retrieval::search_control::acquire(job_id)?;
    let runtime = crate::spaces::knowledge::runtime(&app);
    Ok(tokio::select! {
        biased;
        _ = cancellation.cancelled() => Err("knowledge-search-cancelled".to_owned()),
        retrieved_chunks = retrieval::hybrid::search(&runtime, request, &cancellation) => retrieved_chunks,
    }?)
}

#[tauri::command]
pub async fn list_related_content<R: Runtime>(
    app: AppHandle<R>,
    space_id: String,
    node_id: String,
) -> Result<retrieval::related::RelatedContentResponse, AppError> {
    let runtime = crate::spaces::knowledge::runtime(&app);
    Ok((retrieval::related::list(&runtime, &space_id, &node_id).await)?)
}
