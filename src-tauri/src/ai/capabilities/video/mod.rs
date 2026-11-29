use tauri::AppHandle;
use tokio_util::sync::CancellationToken;

use crate::ai::{
    contracts::{
        GeneratedVideo, VideoGenerationInput, VideoInputMode, VideoModelSpec, VideoTaskInput,
    },
    models::ModelExecutionTarget,
    providers::resolve_provider,
    transport::SecurityContext,
};
use crate::foundation::app_error::{AppError, AppResult};

pub mod materialize;
mod output;
pub use materialize::materialize;

const MAX_INLINE_REFERENCES_BYTES: usize = 64 * 1024 * 1024;

#[derive(Debug)]
pub struct VideoGenerationRequest {
    pub target: ModelExecutionTarget,
    pub prompt: String,
    pub ratio: String,
    pub duration_seconds: u8,
    pub input: VideoTaskInput,
}

pub fn validate_model_selection(
    target: &ModelExecutionTarget,
    mode: VideoInputMode,
    reference_count: usize,
    duration_seconds: u8,
    ratio: &str,
) -> AppResult<()> {
    let adapter = resolve_provider(target.model_provider_kind()?)
        .as_video_generation()
        .ok_or_else(|| {
            AppError::capability_not_supported(target.provider(), "video generation")
        })?;
    let spec = adapter.model_spec(target.model()).ok_or_else(|| {
        AppError::capability_not_supported(target.provider(), "the requested video model")
    })?;
    spec.validate_parameters(mode, reference_count, duration_seconds, ratio)
        .map_err(AppError::invalid)
}

pub async fn generate(
    _app: &AppHandle,
    request: VideoGenerationRequest,
    cancellation: &CancellationToken,
    stage: impl Fn(&str) -> Result<(), String> + Send + Sync + 'static,
) -> AppResult<GeneratedVideo> {
    validate(&request)?;

    let adapter = resolve_provider(request.target.model_provider_kind()?)
        .as_video_generation()
        .ok_or_else(|| {
            AppError::capability_not_supported(request.target.provider(), "video generation")
        })?;
    let spec = adapter.model_spec(request.target.model()).ok_or_else(|| {
        AppError::capability_not_supported(request.target.provider(), "the requested video model")
    })?;
    spec.validate_input(&request.input, request.duration_seconds, &request.ratio)
        .map_err(AppError::invalid)?;

    let input = prepare_input(request.input, adapter.accepts_reference_urls(), cancellation).await?;
    let context = SecurityContext::from_target(&request.target).await?;
    let provider_request = VideoGenerationInput {
        prompt: request.prompt,
        ratio: request.ratio,
        duration_seconds: request.duration_seconds,
        input,
    };

    adapter
        .generate(&context, &provider_request, cancellation, Box::new(stage))
        .await
}

pub fn validate(request: &VideoGenerationRequest) -> AppResult<()> {
    if request.prompt.trim().is_empty()
        || request.prompt.encode_utf16().count() > 16_000
        || request.ratio.trim().is_empty()
        || request.duration_seconds == 0
    {
        return Err(AppError::invalid("Video generation request is invalid"));
    }
    if matches!(
        &request.input,
        VideoTaskInput::ReferenceImages { images } if images.is_empty()
    ) {
        return Err(AppError::invalid(
            "Reference-to-video requires at least one image",
        ));
    }
    Ok(())
}

/// Convert locally selected references to the transport supported by the Provider.
/// The enum shape is retained, so frame ordering and reference-image roles survive delivery.
async fn prepare_input(
    input: VideoTaskInput,
    accepts_urls: bool,
    cancellation: &CancellationToken,
) -> AppResult<VideoTaskInput> {
    let storage_available = accepts_urls && crate::object_storage::available().await;
    let mut inline_bytes = 0usize;

    match input {
        VideoTaskInput::TextToVideo => Ok(VideoTaskInput::TextToVideo),
        VideoTaskInput::ImageToVideo { image } => Ok(VideoTaskInput::ImageToVideo {
            image: prepare_reference_image(image, storage_available, &mut inline_bytes, cancellation).await?,
        }),
        VideoTaskInput::FirstLastFrame {
            first_frame,
            last_frame,
        } => Ok(VideoTaskInput::FirstLastFrame {
            first_frame: prepare_reference_image(
                first_frame,
                storage_available,
                &mut inline_bytes,
                cancellation,
            )
            .await?,
            last_frame: prepare_reference_image(
                last_frame,
                storage_available,
                &mut inline_bytes,
                cancellation,
            )
            .await?,
        }),
        VideoTaskInput::ReferenceImages { images } => {
            let mut prepared = Vec::with_capacity(images.len());
            for image in images {
                prepared.push(
                    prepare_reference_image(
                        image,
                        storage_available,
                        &mut inline_bytes,
                        cancellation,
                    ).await?,
                );
            }
            Ok(VideoTaskInput::ReferenceImages { images: prepared })
        }
    }
}

async fn prepare_reference_image(
    item: String,
    storage_available: bool,
    inline_bytes: &mut usize,
    cancellation: &CancellationToken,
) -> AppResult<String> {
    if cancellation.is_cancelled() {
        return Err(AppError::cancelled("Video generation was cancelled"));
    }
    if item.starts_with("http://") || item.starts_with("https://") {
        return Ok(item);
    }

    let (media_type, bytes) = if let Some(data_uri) = item.strip_prefix("data:") {
        let (media_type, encoded) = data_uri
            .split_once(";base64,")
            .ok_or_else(|| AppError::invalid("Reference image data URI is invalid"))?;
        (
            media_type.to_owned(),
            decode_reference_image(encoded, super::files::MAX_UPLOAD_BYTES)?,
        )
    } else {
        let path = std::path::Path::new(&item);
        if !path.is_file() {
            return Err(AppError::invalid("Reference image path is unavailable"));
        }
        let read = super::files::read_file_bounded(path, super::files::MAX_UPLOAD_BYTES);
        let bytes = tokio::select! {
            _ = cancellation.cancelled() => {
                return Err(AppError::cancelled("Video generation was cancelled"));
            }
            result = read => result?,
        };
        let media_type = mime_guess::from_path(path)
            .first_or_octet_stream()
            .to_string();
        (media_type, bytes)
    };

    if storage_available {
        tokio::select! {
            _ = cancellation.cancelled() => {
                Err(AppError::cancelled("Video generation was cancelled"))
            }
            result = crate::object_storage::upload_media(bytes, &media_type) => result,
        }
    } else {
        use base64::Engine;
        let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
        let value = format!("data:{media_type};base64,{encoded}");
        *inline_bytes = inline_bytes
            .checked_add(value.len())
            .filter(|total| *total <= MAX_INLINE_REFERENCES_BYTES)
            .ok_or_else(|| {
                AppError::invalid("Inline reference images exceed the 64 MiB budget")
            })?;
        Ok(value)
    }
}

fn decode_reference_image(encoded: &str, maximum_bytes: usize) -> AppResult<Vec<u8>> {
    use base64::Engine;
    if encoded.len() > maximum_bytes.div_ceil(3).saturating_mul(4) {
        return Err(AppError::invalid(
            "Reference image exceeds the 32 MiB upload limit",
        ));
    }
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|error| AppError::invalid(format!("Invalid reference image: {error}")))?;
    if bytes.len() > maximum_bytes {
        return Err(AppError::invalid(
            "Reference image exceeds the 32 MiB upload limit",
        ));
    }
    Ok(bytes)
}
