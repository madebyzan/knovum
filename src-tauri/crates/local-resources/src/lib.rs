use std::{path::PathBuf, sync::Arc, time::Duration};

// Release builds consume these supplier crates via `build.rs` Cargo `links` metadata
// (`DEP_KNOVUM_*_DIRECTORY`) without embedding build-host paths into the binary.
#[cfg(not(debug_assertions))]
use knovum_inference_libraries as _;
#[cfg(not(debug_assertions))]
use knovum_media_libraries as _;

use knovum_foundation_core::{
    app_error::{AppError, AppErrorCode},
    app_paths::AppPaths,
    settings_store::SettingsStore,
};
use serde::Serialize;
use tokio::sync::oneshot;
use tokio_util::sync::CancellationToken;

use model_catalog::LocalModelId;
use models::{catalog::ModelKind, ModelStatus};
use preparation::ResourcePreparationTarget;
use preparation_progress::ResourcePreparationProgress;

mod download;
mod filesystem;
pub mod manifest;
pub mod model_availability;
pub mod model_catalog;
pub mod model_preparation;
pub mod model_selection;
pub mod models;
pub mod preparation;
pub mod preparation_progress;
pub mod runtimes;
mod shared_installation;
pub mod system_memory;
pub mod tools;
mod verification;

pub use filesystem::installed_bytes;

pub struct LocalResourceInventory {
    pub platform: &'static str,
    pub ffmpeg: ToolStatus,
    pub yt_dlp: ToolStatus,
    pub deno: ToolStatus,
    pub has_bundled_inference: bool,
    pub models: ModelStatuses,
}

#[derive(Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ToolStatus {
    available: bool,
    path: Option<String>,
}

#[derive(Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ModelStatuses {
    transcription: Vec<ModelStatus>,
    image_segmentation: ModelStatus,
    text_embedding_config: ModelStatus,
    text_embedding_modules: ModelStatus,
    text_embedding_pooling_config: ModelStatus,
    text_embedding_sentence_transformers_config: ModelStatus,
    text_embedding_tokenizer: ModelStatus,
    text_embedding_tokenizer_config: ModelStatus,
    text_embedding_weights: ModelStatus,
    voxcpm2: Vec<ModelStatus>,
    speech_alignment: Vec<ModelStatus>,
    speech_separation: Vec<ModelStatus>,
    diarization: Vec<ModelStatus>,
}

pub fn inventory(
    paths: &dyn AppPaths,
    settings: &dyn SettingsStore,
) -> Result<LocalResourceInventory, String> {
    runtimes::inference::resolve(paths)?;
    Ok(LocalResourceInventory {
        platform: knovum_foundation_core::platform_dir::platform_directory(),
        ffmpeg: tool_status_from_path(tools::resolve_ffmpeg(paths)?),
        yt_dlp: tool_status_from_path(tools::resolve_yt_dlp(paths)?),
        deno: tool_status_from_path(tools::resolve_deno(paths)?),
        has_bundled_inference: true,
        models: model_statuses(paths, settings)?,
    })
}

pub async fn prepare_resource(
    paths: Arc<dyn AppPaths>,
    target: ResourcePreparationTarget,
    job_id: String,
    title: String,
    on_progress: impl Fn(ResourcePreparationProgress) + Send + Sync + 'static,
) -> Result<(), AppError> {
    if matches!(
        &target,
        ResourcePreparationTarget::Transcription | ResourcePreparationTarget::SpeechAlignment
    ) && target.models().is_none()
    {
        return Err(
            "unsupported_device: compiled speech resources are not available on this platform"
                .into(),
        );
    }
    let request = preparation::begin(&job_id, &title, target.clone())?;
    let (finished_tx, finished_rx) = oneshot::channel();
    tokio::spawn(async move {
        let effective_target = match target {
            ResourcePreparationTarget::Model { model } if !model.is_transcription() => {
                model.preparation()
            }
            other => other,
        };
        let preparation_outcome = match effective_target {
            target @ (ResourcePreparationTarget::Transcription
            | ResourcePreparationTarget::SpeechSynthesis
            | ResourcePreparationTarget::TextEmbedding
            | ResourcePreparationTarget::ImageSegmentation
            | ResourcePreparationTarget::SpeechAlignment
            | ResourcePreparationTarget::SpeechSeparation
            | ResourcePreparationTarget::SpeechDiarization
            | ResourcePreparationTarget::VoiceDesign
            | ResourcePreparationTarget::Model { .. }) => {
                let kinds = target
                    .models()
                    .expect("model preparation targets own a fixed model profile");
                model_preparation::prepare_models_for_request(
                    paths,
                    kinds,
                    request,
                    &CancellationToken::new(),
                    &mut |progress| on_progress(progress),
                )
                .await
                .map(|_| ())
            }
            ResourcePreparationTarget::MediaImportTools => {
                tools::prepare_media_import_tools_for_request(
                    paths,
                    request,
                    &CancellationToken::new(),
                    &mut |progress| on_progress(progress),
                )
                .await
                .map(|_| ())
            }
        };
        let _ = finished_tx.send(preparation_outcome);
    });
    let outcome = finished_rx
        .await
        .map_err(|_| "Resource preparation task ended unexpectedly")?;
    outcome.map_err(|message| {
        if message == verification::RESOURCE_PREPARATION_CANCELLED {
            AppError::new(AppErrorCode::LocalResourcePreparationCancelled, message)
        } else {
            message.into()
        }
    })?;
    Ok(())
}

pub async fn remove_model(
    paths: Arc<dyn AppPaths>,
    settings: &dyn SettingsStore,
    model: LocalModelId,
) -> Result<(), AppError> {
    if model == LocalModelId::Qwen3Embedding {
        return Err(AppError::invalid(
            "Essential local models are managed by the application",
        ));
    }
    let usage = tokio::time::timeout(
        Duration::from_secs(2),
        model_preparation::locks::resource_lock(
            model.snapshot().ok_or("Model snapshot is unavailable")?,
        )?
        .write_owned(),
    )
    .await
    .map_err(|_| {
        AppError::new(
            AppErrorCode::ResourceInUse,
            "This model is used by an active job",
        )
    })?;
    if model.is_transcription() && model_selection::transcription(settings)? == model {
        return Err(AppError::invalid(
            "Select another transcription model before removing the active model",
        ));
    }
    knovum_foundation_core::blocking::run(move || remove_snapshot(paths.as_ref(), model)).await?;
    drop(usage);
    Ok(())
}

fn remove_snapshot(paths: &dyn AppPaths, model: LocalModelId) -> Result<(), String> {
    let snapshot = model.snapshot().ok_or("Model snapshot is unavailable")?;
    let target = models::snapshot_directory(paths, snapshot)?;
    let parent = target
        .parent()
        .ok_or("Model snapshot root is unavailable")?;
    if !parent.exists() {
        return Ok(());
    }
    filesystem::verify_managed_root(
        paths,
        parent
            .parent()
            .ok_or("Model resource root is unavailable")?,
    )?;
    filesystem::verify_regular_directory(parent)?;
    filesystem::remove_owned_directory(&target, parent)
}

fn model_statuses(
    paths: &dyn AppPaths,
    settings: &dyn SettingsStore,
) -> Result<ModelStatuses, String> {
    Ok(ModelStatuses {
        transcription: model_selection::transcription(settings)?
            .transcription_models()
            .iter()
            .copied()
            .map(|kind| model_status(paths, kind))
            .collect::<Result<Vec<_>, _>>()?,
        image_segmentation: model_status(
            paths,
            model_selection::image(
                settings,
                model_catalog::LocalModelCapability::ImageSegmentation,
            )?
            .snapshot()
            .expect("Image model owns a snapshot")
            .models()[0],
        )?,
        text_embedding_config: model_status(paths, ModelKind::TextEmbeddingConfig)?,
        text_embedding_modules: model_status(paths, ModelKind::TextEmbeddingModules)?,
        text_embedding_pooling_config: model_status(paths, ModelKind::TextEmbeddingPoolingConfig)?,
        text_embedding_sentence_transformers_config: model_status(
            paths,
            ModelKind::TextEmbeddingSentenceTransformersConfig,
        )?,
        text_embedding_tokenizer: model_status(paths, ModelKind::TextEmbeddingTokenizer)?,
        text_embedding_tokenizer_config: model_status(
            paths,
            ModelKind::TextEmbeddingTokenizerConfig,
        )?,
        text_embedding_weights: model_status(paths, ModelKind::TextEmbeddingWeights)?,
        voxcpm2: models::catalog::VOXCPM2_MODELS
            .iter()
            .copied()
            .map(|kind| model_status(paths, kind))
            .collect::<Result<Vec<_>, _>>()?,
        speech_alignment: models::catalog::SPEECH_ALIGNMENT_MODELS
            .iter()
            .copied()
            .map(|kind| model_status(paths, kind))
            .collect::<Result<Vec<_>, _>>()?,
        speech_separation: models::catalog::SPEECH_SEPARATION_MODELS
            .iter()
            .copied()
            .map(|kind| model_status(paths, kind))
            .collect::<Result<Vec<_>, _>>()?,
        diarization: model_selection::speech_diarization(settings)?
            .snapshot()
            .expect("Diarization owns a snapshot")
            .models()
            .iter()
            .copied()
            .map(|kind| model_status(paths, kind))
            .collect::<Result<Vec<_>, _>>()?,
    })
}

fn model_status(paths: &dyn AppPaths, model: ModelKind) -> Result<ModelStatus, String> {
    models::status(paths, models::catalog::descriptor(model))
}

fn tool_status_from_path(path: Option<PathBuf>) -> ToolStatus {
    ToolStatus {
        available: path.is_some(),
        path: path.map(|value| value.to_string_lossy().into_owned()),
    }
}
