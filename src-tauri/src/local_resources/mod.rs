use std::path::PathBuf;

// Release builds consume these supplier crates via `build.rs` Cargo `links` metadata
// (`DEP_KNOVUM_*_DIRECTORY`) without embedding build-host paths into the binary.
#[cfg(not(debug_assertions))]
use knovum_inference_libraries as _;
#[cfg(not(debug_assertions))]
use knovum_media_libraries as _;

use serde::Serialize;
use tauri::AppHandle;

use models::{catalog::ModelKind, ModelStatus};

mod download;
mod filesystem;
pub(crate) mod manifest;
pub(crate) mod model_availability;
pub(crate) mod model_catalog;
pub(crate) mod model_commands;
pub(crate) mod model_preparation;
pub(crate) mod model_selection;
pub(crate) mod models;
pub(crate) mod preparation;
pub(crate) mod preparation_commands;
pub(crate) mod preparation_progress;
pub(crate) mod runtimes;
pub(crate) mod shared_installation;
pub(crate) mod system_memory;
pub(crate) mod tools;
mod verification;

pub(crate) use filesystem::installed_bytes;

pub(crate) struct LocalResourceInventory {
    pub(crate) platform: &'static str,
    pub(crate) ffmpeg: ToolStatus,
    pub(crate) yt_dlp: ToolStatus,
    pub(crate) deno: ToolStatus,
    pub(crate) has_bundled_inference: bool,
    pub(crate) models: ModelStatuses,
}

#[derive(Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub(crate) struct ToolStatus {
    available: bool,
    path: Option<String>,
}

#[derive(Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub(crate) struct ModelStatuses {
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

pub(crate) fn inventory(app: &AppHandle) -> Result<LocalResourceInventory, String> {
    runtimes::inference::resolve(app)?;
    Ok(LocalResourceInventory {
        platform: crate::foundation::platform_dir::platform_directory(),
        ffmpeg: tool_status_from_path(tools::resolve_ffmpeg(app)?),
        yt_dlp: tool_status_from_path(tools::resolve_yt_dlp(app)?),
        deno: tool_status_from_path(tools::resolve_deno(app)?),
        has_bundled_inference: true,
        models: model_statuses(app)?,
    })
}

fn model_statuses(app: &AppHandle) -> Result<ModelStatuses, String> {
    Ok(ModelStatuses {
        transcription: model_selection::transcription(app)?
            .transcription_models()
            .iter()
            .copied()
            .map(|kind| model_status(app, kind))
            .collect::<Result<Vec<_>, _>>()?,
        image_segmentation: model_status(
            app,
            model_selection::image(app, model_catalog::LocalModelCapability::ImageSegmentation)?
                .snapshot()
                .expect("Image model owns a snapshot")
                .models()[0],
        )?,
        text_embedding_config: model_status(app, ModelKind::TextEmbeddingConfig)?,
        text_embedding_modules: model_status(app, ModelKind::TextEmbeddingModules)?,
        text_embedding_pooling_config: model_status(app, ModelKind::TextEmbeddingPoolingConfig)?,
        text_embedding_sentence_transformers_config: model_status(
            app,
            ModelKind::TextEmbeddingSentenceTransformersConfig,
        )?,
        text_embedding_tokenizer: model_status(app, ModelKind::TextEmbeddingTokenizer)?,
        text_embedding_tokenizer_config: model_status(
            app,
            ModelKind::TextEmbeddingTokenizerConfig,
        )?,
        text_embedding_weights: model_status(app, ModelKind::TextEmbeddingWeights)?,
        voxcpm2: models::catalog::VOXCPM2_MODELS
            .iter()
            .copied()
            .map(|kind| model_status(app, kind))
            .collect::<Result<Vec<_>, _>>()?,
        speech_alignment: models::catalog::SPEECH_ALIGNMENT_MODELS
            .iter()
            .copied()
            .map(|kind| model_status(app, kind))
            .collect::<Result<Vec<_>, _>>()?,
        speech_separation: models::catalog::SPEECH_SEPARATION_MODELS
            .iter()
            .copied()
            .map(|kind| model_status(app, kind))
            .collect::<Result<Vec<_>, _>>()?,
        diarization: model_selection::speech_diarization(app)?
            .snapshot()
            .expect("Diarization owns a snapshot")
            .models()
            .iter()
            .copied()
            .map(|kind| model_status(app, kind))
            .collect::<Result<Vec<_>, _>>()?,
    })
}

fn model_status(app: &AppHandle, model: ModelKind) -> Result<ModelStatus, String> {
    models::status(app, models::catalog::descriptor(model))
}

fn tool_status_from_path(path: Option<PathBuf>) -> ToolStatus {
    ToolStatus {
        available: path.is_some(),
        path: path.map(|value| value.to_string_lossy().into_owned()),
    }
}
