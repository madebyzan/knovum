use std::path::Path;

use image::{imageops::FilterType, DynamicImage, ImageReader, Limits, RgbaImage};
use serde_json::{json, Value};
use tauri::{ipc::Channel, AppHandle};
use tokio_util::sync::CancellationToken;

use super::{node::required_string, picture, RunEnrichmentJobRequest};
use crate::{
    foundation::{app_error::AppError, blocking},
    spaces::{
        assets::image_tensors,
        assets::{
            authorize_spaces_asset,
            transcription::{send_progress, MediaTranscriptionProgress},
        },
        enrichment::{
            commit, ensure_active,
            jobs::recognition_source::{self, Picture, RecognitionSource},
            recognized_text::RECOGNIZED_TEXT_ROLE,
        },
        knowledge::indexing::{self, KnowledgeChunkInput},
    },
};
use knovum_ai::local_runtime::image::{compute::ImageTensor, text_recognition};
use knovum_local_resources::{model_catalog::LocalModelId, model_preparation};

/// Past this a source is shrunk rather than refused: no text worth reading needs more pixels, and
/// the bound keeps every tensor inside what the worker admits.
const MAX_LONG_EDGE: u32 = 4096;

pub(super) async fn run(
    app: &AppHandle,
    request: &RunEnrichmentJobRequest,
    payload: &Value,
    progress: &Channel<MediaTranscriptionProgress>,
    cancellation: &CancellationToken,
) -> Result<Value, AppError> {
    let revision = request.source_revision.as_str();
    let job_id = request.job_id.as_str();
    let prepared = model_preparation::prepare_models_for_job(
        crate::foundation::tauri_paths::OwnedTauriAppPaths::shared(app),
        knovum_local_resources::preparation::ResourcePreparationTarget::Model {
            model: LocalModelId::PpOcrV6Small,
        },
        &format!("resource:{job_id}"),
        "Preparing text recognition",
        cancellation,
        &mut |_| {},
    )
    .await
    .map_err(|error| format!("local-resource-unavailable: {error}"))?;
    // Passages belong to the node's source text, whatever revision of the picture they were read
    // from; the record names that revision.
    let passage_revision = required_string(payload, "sourceRevision")?;
    let sources = recognition_source::sources(payload);
    let mut chunks = Vec::new();
    for (index, source) in sources.iter().enumerate() {
        ensure_active(cancellation)?;
        let path = match &source.picture {
            Picture::Shown => picture::shown(app, payload).await?,
            Picture::Resource { path, .. } => authorize_spaces_asset(app, Path::new(path))?,
        };
        let tensor = blocking::run(move || read_source(&path)).await?;
        let lines = text_recognition::recognize(
            &crate::ai::runtime(app),
            job_id,
            revision,
            tensor,
            &prepared,
            cancellation,
        )
        .await?;
        chunks.extend(passages(
            source,
            &super::recognition_reading::text(&lines),
            passage_revision,
        ));
        let done = (index + 1) * 100 / sources.len();
        send_progress(progress, "recognizingText", done as u8);
    }
    let record = json!({
        "sourceRevision": revision,
        "modelSpecId": text_recognition::spec_id(),
        "generatedAt": crate::foundation::clock::unix_time_millis()?,
    });
    commit::publish_text_recognition(
        app,
        (&request.space_id, &request.node_id),
        commit::PublicationGuard {
            source_revision: Some(revision),
            job_id: Some(job_id),
            media_knowledge: None,
            cancellation: Some(cancellation),
        },
        record,
        chunks,
    )
    .await
}

/// A document picture's passages name the resource they were read from, so its text can be shown
/// beside it rather than mixed into the document's.
fn passages(source: &RecognitionSource, text: &str, revision: &str) -> Vec<KnowledgeChunkInput> {
    let mut metadata = json!({ "role": RECOGNIZED_TEXT_ROLE });
    if let Picture::Resource { id, .. } = &source.picture {
        metadata["resourceId"] = Value::from(id.as_str());
    }
    indexing::chunks(
        source.kind,
        text,
        revision,
        source.location.clone(),
        metadata,
    )
    .into_iter()
    .map(KnowledgeChunkInput::from)
    .collect()
}

fn read_source(path: &Path) -> Result<ImageTensor, String> {
    let mut reader = ImageReader::open(path)
        .map_err(|error| error.to_string())?
        .with_guessed_format()
        .map_err(|error| error.to_string())?;
    let mut limits = Limits::default();
    limits.max_alloc = Some(512 * 1024 * 1024);
    reader.limits(limits);
    let source = reader.decode().map_err(|error| error.to_string())?;
    let bounded = if source.width().max(source.height()) > MAX_LONG_EDGE {
        source.resize(MAX_LONG_EDGE, MAX_LONG_EDGE, FilterType::Triangle)
    } else {
        source
    };
    Ok(image_tensors::rgb_tensor(&on_paper(bounded)))
}

/// Transparent pixels hold arbitrary colour, and dark text on a transparent screenshot would vanish
/// into the black they usually carry. Text is read the way it is seen: on a white page.
fn on_paper(source: DynamicImage) -> RgbaImage {
    let mut image = source.into_rgba8();
    for pixel in image.pixels_mut() {
        let alpha = u32::from(pixel[3]);
        for channel in &mut pixel.0[..3] {
            *channel = ((u32::from(*channel) * alpha + 255 * (255 - alpha)) / 255) as u8;
        }
        pixel[3] = 255;
    }
    image
}

#[cfg(test)]
#[path = "recognition_tests.rs"]
mod tests;
