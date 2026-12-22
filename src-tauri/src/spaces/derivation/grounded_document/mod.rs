mod completion;
pub(crate) mod persistence;
mod prompt;
pub(crate) mod provenance;
#[cfg(test)]
mod tests;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{ipc::Channel, AppHandle};

use super::stage;
use crate::foundation::app_error::AppError;
use crate::spaces::actions::catalog::parameters::DocumentOutputFormat;
use crate::spaces::derivation::source_inputs::{self, SourceInput};
use crate::spaces::{
    db,
    knowledge::{
        grounding,
        retrieval::hybrid::{self, HybridSearchRequest},
    },
};
use knovum_ai::{
    contracts::{ExecutionCapability, ExecutionSource, TaskExecutionTarget, TaskTargetSelection},
    tasks::completion as task_completion,
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GenerateGroundedDocumentRequest {
    id: String,
    space_id: String,
    output_node_id: String,
    inputs: Vec<SourceInput>,
    purpose: String,
    #[serde(default)]
    output_format: DocumentOutputFormat,
    target: TaskTargetSelection,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GroundedDocumentOutput {
    node_id: String,
    data: Value,
}

pub(super) async fn generate_for_action(
    authority: crate::spaces::derivation::contracts::ExecutionAuthority,
    app: AppHandle,
    request: GenerateGroundedDocumentRequest,
    stages: Channel<String>,
    cancellation: &tokio_util::sync::CancellationToken,
) -> Result<GroundedDocumentOutput, AppError> {
    let pool = db::pool(&app).await?;
    let target = crate::spaces::ai_policy::resolve_task(
        &app,
        pool,
        &request.space_id,
        request.target.clone(),
        ExecutionCapability::TextGeneration,
    )
    .await?;
    authority.require_active(pool).await?;
    if let Err(error) = persistence::start(&app, &request, &authority).await {
        let settlement = super::failure::fail_pending(&app, &request.output_node_id).await;
        return Err(super::failure::with_settlement(error.into(), settlement));
    }
    let generated_document = execute(&app, &request, &target, &stages, cancellation.clone()).await;
    match generated_document {
        Ok(generated) => {
            if let Some(usage) = generated.usage.as_ref() {
                crate::spaces::runs::record_usage(
                    db::pool(&app).await?,
                    &request.id,
                    usage.prompt_tokens,
                    usage.completion_tokens,
                    usage.total_tokens,
                )
                .await?;
            }
            Ok(
                completion::complete(&app, &request, generated, &authority, &stages, cancellation)
                    .await?,
            )
        }
        Err(error) => {
            let settlement = persistence::fail(&app, &request.id, &error.message).await;
            Err(super::failure::with_settlement(error, settlement))
        }
    }
}

async fn execute(
    app: &AppHandle,
    request: &GenerateGroundedDocumentRequest,
    target: &TaskExecutionTarget,
    stages: &Channel<String>,
    cancellation: tokio_util::sync::CancellationToken,
) -> Result<GeneratedDocument, AppError> {
    let sources = if request.inputs.is_empty() {
        Vec::new()
    } else {
        stage(stages, "retrieving")?;
        let sources = retrieve(app, request, &cancellation).await?;
        if sources.is_empty() {
            return Err("Selected resources contain no current indexed knowledge".into());
        }
        sources
    };
    stage(stages, "generating")?;
    let completion = task_completion::complete_with_progress(
        &crate::ai::runtime(app),
        target.clone(),
        prompt::request(&request.purpose, &sources, request.output_format)?,
        cancellation,
        Some(crate::spaces::runs::live_activity::progress_callback(
            request.id.clone(),
        )),
    )
    .await?;
    let (title, text, citations) =
        finalize_generated_document(&completion.text, &sources, &request.space_id)?;
    Ok(GeneratedDocument {
        title,
        text,
        execution_source: completion.execution_source,
        usage: completion.usage,
        citations,
    })
}

pub(super) fn finalize_generated_document(
    raw: &str,
    sources: &[Value],
    current_space_id: &str,
) -> Result<(Option<String>, String, Value), String> {
    let (title, body) = match crate::spaces::assets::node_payload::extract_markdown_heading(raw) {
        Some((heading, body)) if !body.trim().is_empty() => {
            let clean = grounding::prompt::strip_citation_markers(&heading)
                .trim()
                .to_owned();
            ((!clean.is_empty()).then_some(clean), body)
        }
        _ => (None, raw.to_owned()),
    };
    let (text, citations) =
        grounding::prompt::finalize_citations(&body, sources, current_space_id)?;
    Ok((title, text, citations))
}

/// The passages of the selected resources that serve the document's purpose.
async fn retrieve(
    app: &AppHandle,
    request: &GenerateGroundedDocumentRequest,
    cancellation: &tokio_util::sync::CancellationToken,
) -> Result<Vec<Value>, AppError> {
    let runtime = crate::spaces::knowledge::runtime(app);
    crate::spaces::knowledge::retrieval::rebuild::prepare_space_index(
        &runtime,
        &request.space_id,
        Some(source_inputs::node_ids(&request.inputs)),
        &request.id,
        cancellation,
    )
    .await?;
    let retrieval = hybrid::search(
        &runtime,
        HybridSearchRequest {
            semantic: true,
            space_id: Some(request.space_id.clone()),
            query: request.purpose.clone(),
            node_ids: Some(source_inputs::node_ids(&request.inputs)),
        },
        cancellation,
    )
    .await?;
    Ok(grounding::prompt::select_sources(retrieval.matches)?)
}

struct GeneratedDocument {
    title: Option<String>,
    text: String,
    execution_source: ExecutionSource,
    usage: Option<knovum_ai::contracts::TokenUsage>,
    citations: Value,
}
