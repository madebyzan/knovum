use tauri::AppHandle;
use tokio_util::sync::CancellationToken;

use crate::ai::{
    contracts::{GeneratedVideo, VideoGenerationInput},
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
    pub mode: VideoInputMode,
    pub reference_images: Vec<String>,
}

pub fn validate_model_selection(
    target: &ModelExecutionTarget,
    mode: VideoInputMode,
    reference_count: usize,
    duration_seconds: u8,
    ratio: &str,
) -> AppResult<()> {
    let provider = resolve_provider(target.model_provider_kind()?);
    let adapter = provider.as_video_generation().ok_or_else(|| {
        AppError::capability_not_supported(target.provider(), "video generation")
    })?;
    let spec = adapter.model_spec(target.model()).ok_or_else(|| {
        AppError::capability_not_supported(target.provider(), "the requested video model")
    })?;
    spec.validate_parameters(mode, reference_count, duration_seconds, ratio)
        .map_err(AppError::invalid)
}

pub fn validate_model_selection(
    target: &ModelExecutionTarget,
    mode: VideoInputMode,
    reference_count: usize,
    duration_seconds: u8,
    ratio: &str,
) -> AppResult<()> {
    let provider = crate::ai::providers::resolve_provider(target.model_provider_kind()?);
    let adapter = provider.as_video_generation().ok_or_else(|| {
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
    let kind = request.target.model_provider_kind()?;
    let provider = resolve_provider(kind);
    let video_generation = provider.as_video_generation().ok_or_else(|| {
        AppError::capability_not_supported(request.target.provider(), "video generation")
    })?;

    let prepared_images = prepare_reference_images(
        request.reference_images,
        video_generation.accepts_reference_urls(),
    )
    .await?;
    let ctx = SecurityContext::from_target(&request.target).await?;
    let req = VideoGenerationInput {
        prompt: request.prompt,
        ratio: request.ratio,
        duration_seconds: request.duration_seconds,
        input: VideoTaskInput::from_mode(request.mode, prepared_images)?,
    };

    video_generation
        .generate(&ctx, &req, cancellation, Box::new(stage))
        .await
}

/// Reference delivery follows one rule: with user-configured object storage
/// the pixels are uploaded once and the API fetches them by URL; without it
/// they travel inline as a data URI, inside the request-size budget.
async fn prepare_reference_images(
    images: Vec<String>,
    accepts_urls: bool,
) -> AppResult<Vec<String>> {
    let storage_available = accepts_urls && crate::object_storage::available().await;
    let mut prepared_images = Vec::with_capacity(images.len());
    let mut inline_bytes = 0;
    for item in images {
        if item.starts_with("http://") || item.starts_with("https://") {
            prepared_images.push(item);
            continue;
        }
        let (media_type, bytes) = if let Some(encoded_reference) = item.strip_prefix("data:") {
            let (mime_part, base64_payload) = encoded_reference
                .split_once(";base64,")
                .ok_or_else(|| AppError::invalid("Reference image data URI is invalid"))?;
            let decoded_bytes =
                decode_reference_image(base64_payload, super::files::MAX_UPLOAD_BYTES)?;
            (mime_part.to_owned(), decoded_bytes)
        } else {
            let path = std::path::Path::new(&item);
            if !path.is_file() {
                return Err(AppError::invalid("Reference image path is unavailable"));
            }
            let bytes =
                super::files::read_file_bounded(path, super::files::MAX_UPLOAD_BYTES).await?;
            let mime = mime_guess::from_path(path)
                .first_or_octet_stream()
                .to_string();
            (mime, bytes)
        };
        if storage_available {
            let url = crate::object_storage::upload_media(bytes, &media_type).await?;
            prepared_images.push(url);
        } else {
            use base64::Engine;
            let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
            push_inline_reference(
                &mut prepared_images,
                &mut inline_bytes,
                format!("data:{media_type};base64,{encoded}"),
            )?;
        }
    }
    Ok(prepared_images)
}

fn push_inline_reference(
    prepared: &mut Vec<String>,
    total_bytes: &mut usize,
    value: String,
) -> AppResult<()> {
    *total_bytes = total_bytes
        .checked_add(value.len())
        .filter(|total| *total <= MAX_INLINE_REFERENCES_BYTES)
        .ok_or_else(|| AppError::invalid("Inline reference images exceed the 64 MiB budget"))?;
    prepared.push(value);
    Ok(())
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

fn validate(request: &VideoGenerationRequest) -> AppResult<()> {
    if request.prompt.trim().is_empty()
        || request.ratio.trim().is_empty()
        || request.duration_seconds == 0
    {
        return Err(AppError::new(
            "invalid_request",
            "Video generation request is invalid",
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests;
