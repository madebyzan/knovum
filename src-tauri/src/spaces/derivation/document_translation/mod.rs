mod engine;
mod persistence;
pub(crate) mod preview;
mod segments;
mod source_extract;
#[cfg(test)]
mod tests;
mod tiptap_markdown;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{ipc::Channel, AppHandle};
use tokio_util::sync::CancellationToken;

use super::{action_execution::ExecutionAuthority, failure, source_inputs::SourceInput, stage};
use crate::{
    ai::{contracts::ExecutionCapability, settings, tasks::TaskTargetSelection},
    foundation::app_error::AppError,
    spaces::{actions::catalog::parameters::DocumentOutputFormat, db},
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct TranslateDocumentRequest {
    pub(super) id: String,
    pub(super) space_id: String,
    pub(super) output_node_id: String,
    pub(super) inputs: Vec<SourceInput>,
    pub(super) target_language: String,
    #[serde(default)]
    pub(super) source_language: Option<String>,
    #[serde(default)]
    pub(super) output_format: DocumentOutputFormat,
    #[serde(default = "default_preserve")]
    pub(super) preserve_target_language_segments: bool,
    #[serde(default)]
    pub(super) title: Option<String>,
    pub(super) target: TaskTargetSelection,
}

fn default_preserve() -> bool {
    true
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TranslatedDocumentOutput {
    pub(super) node_id: String,
    pub(super) data: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) detected_source_language: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub(super) warnings: Vec<String>,
}

pub(super) async fn translate_for_action(
    authority: ExecutionAuthority,
    app: AppHandle,
    request: TranslateDocumentRequest,
    stages: Channel<String>,
    cancellation: &CancellationToken,
) -> Result<TranslatedDocumentOutput, AppError> {
    let target = settings::resolve_task(
        &app,
        request.target.clone(),
        ExecutionCapability::TextGeneration,
    )?;
    let pool = db::pool(&app).await?;
    authority.require_active(pool).await?;
    if let Err(error) = persistence::start_derivation(&app, &request, &authority).await {
        let settlement = failure::fail_pending(&app, &request.output_node_id).await;
        return Err(failure::with_settlement(error.into(), settlement));
    }

    let primary_node_id = request
        .inputs
        .first()
        .map(|item| item.node_id.as_str())
        .unwrap_or_default();
    let source =
        match source_extract::load_node_source(pool, &request.space_id, primary_node_id).await {
            Ok(source) => source,
            Err(error) => {
                let settlement = failure::fail_message(&app, &request.id, &error.message).await;
                return Err(failure::with_settlement(error, settlement));
            }
        };

    stage(&stages, "translating")?;
    let options = engine::TranslationOptions {
        target_language: &request.target_language,
        source_language: request.source_language.as_deref(),
        preserve_target_language_segments: request.preserve_target_language_segments,
        explicit_title: request.title.as_deref(),
    };
    let run_id = request.id.clone();
    let translated = engine::translate_document(
        &app,
        &target,
        &source,
        &options,
        cancellation,
        move |progress| {
            crate::spaces::runs::live_activity::set_stage(&run_id, "translating", Some(progress));
        },
    )
    .await;

    match translated {
        Ok(translated_document) => {
            if let Some(usage) = translated_document.usage.as_ref() {
                crate::spaces::runs::record_usage(
                    pool,
                    &request.id,
                    usage.prompt_tokens,
                    usage.completion_tokens,
                    usage.total_tokens,
                )
                .await?;
            }
            persistence::complete_derivation(
                persistence::CompletionContext {
                    app: &app,
                    request: &request,
                    inherited_citations: &source.inherited_citations,
                    authority: &authority,
                    stages: &stages,
                    cancellation,
                },
                translated_document,
            )
            .await
        }
        Err(error) => {
            let settlement = failure::fail_message(&app, &request.id, &error.message).await;
            Err(failure::with_settlement(error, settlement))
        }
    }
}
