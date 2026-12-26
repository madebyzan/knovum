mod engine;
mod language_detection;
mod persistence;
mod segmentation;
mod source_extraction;
mod syntax_protection;
#[cfg(test)]
mod tests;
mod tiptap_markdown;

use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{ipc::Channel, AppHandle};
use tokio_util::sync::CancellationToken;

use super::{contracts::ExecutionAuthority, failure, source_inputs::SourceInput, stage};
use crate::{
    foundation::app_error::AppError,
    spaces::{actions::catalog::parameters::RenderDocumentFormat, db},
};
use knovum_ai::contracts::{ExecutionCapability, TaskTargetSelection};

/// Resolves the translated output's rendered file format directly from the source node so every
/// translation preserves its original document format (`.pdf` -> PDF, `.docx` -> DOCX, `.pptx` ->
/// PPTX, `.txt` -> TXT, `.html` -> HTML; Markdown/note/website/other -> editable Markdown).
pub(crate) fn output_format_for_source(
    kind: &str,
    payload: &Value,
) -> Option<RenderDocumentFormat> {
    if kind != "file" {
        return None;
    }
    let ext = payload
        .get("fileName")
        .or_else(|| payload.get("assetPath"))
        .and_then(Value::as_str)
        .and_then(|name| Path::new(name).extension())
        .and_then(|value| value.to_str())?
        .to_ascii_lowercase();
    match ext.as_str() {
        "pdf" => Some(RenderDocumentFormat::Pdf),
        "docx" => Some(RenderDocumentFormat::Docx),
        "pptx" => Some(RenderDocumentFormat::Pptx),
        "txt" => Some(RenderDocumentFormat::Txt),
        "html" | "htm" => Some(RenderDocumentFormat::Html),
        _ => None,
    }
}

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
    pub(super) title: Option<String>,
    pub(super) target: TaskTargetSelection,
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
    let pool = db::pool(&app).await?;
    let execution_target = crate::spaces::ai_policy::resolve_task(
        &app,
        pool,
        &request.space_id,
        request.target.clone(),
        ExecutionCapability::TextGeneration,
    )
    .await?;
    authority.require_active(pool).await?;
    if let Err(error) = persistence::start_derivation(&app, &request, &authority).await {
        let settlement = failure::fail_pending(&app, &request.output_node_id).await;
        return Err(failure::with_settlement(error.into(), settlement));
    }

    let primary_node_id = request
        .inputs
        .first()
        .map(|input| input.node_id.as_str())
        .unwrap_or_default();
    let source =
        match source_extraction::load_node_source(pool, &request.space_id, primary_node_id).await {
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
        explicit_title: request.title.as_deref(),
    };
    let run_id = request.id.clone();
    let translated = engine::translate_document(
        &app,
        &execution_target,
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
                    output_format: source.output_format,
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
