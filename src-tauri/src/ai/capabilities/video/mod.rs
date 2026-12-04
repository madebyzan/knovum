use tokio_util::sync::CancellationToken;

use crate::ai::{
    contracts::ModelExecutionTarget,
    contracts::{
        GeneratedVideo, ImageReference, VideoAspectRatio, VideoGenerationInput, VideoInputMode,
        VideoTaskInput,
    },
    models::spec::{self, VideoModelSpec},
    providers::{reference_delivery, resolve_provider},
    transport::SecurityContext,
};
use crate::foundation::app_error::{AppError, AppResult};

pub mod materialize;
mod output;
pub use materialize::materialize;

#[derive(Debug)]
pub struct VideoGenerationRequest {
    pub target: ModelExecutionTarget,
    pub prompt: String,
    pub aspect_ratio: VideoAspectRatio,
    pub duration_seconds: u16,
    /// What the person asked the model to generate from, with the frames still
    /// as rendered pixels.
    pub task: VideoTaskInput<ImageReference>,
}

/// The spec of the model a request would run on: the input modes, frames and
/// lengths a caller may offer, and the budget every frame has to fit.
pub fn model_spec(target: &ModelExecutionTarget) -> AppResult<VideoModelSpec> {
    spec::of_target(target)?
        .video
        .ok_or_else(|| AppError::capability_not_supported(target.model(), "video generation"))
}

pub async fn generate(
    request: VideoGenerationRequest,
    cancellation: &CancellationToken,
    stage: impl Fn(&str) -> Result<(), String> + Send + Sync + 'static,
) -> AppResult<GeneratedVideo> {
    let kind = request.target.model_provider_kind()?;
    let provider = resolve_provider(kind);
    let video_generation = provider.as_video_generation().ok_or_else(|| {
        AppError::capability_not_supported(request.target.provider(), "video generation")
    })?;
    let spec = model_spec(&request.target)?;
    validate(&request, &spec)?;

    let task = reference_delivery::deliver_task(
        request.task,
        video_generation.reference_forms(),
        cancellation,
    )
    .await?;
    let ctx = SecurityContext::from_target(&request.target).await?;
    let req = VideoGenerationInput {
        prompt: request.prompt,
        aspect_ratio: request.aspect_ratio,
        duration_seconds: request.duration_seconds,
        task,
    };

    video_generation
        .generate(&ctx, &req, cancellation, Box::new(stage))
        .await
}

/// The request must be one the configured model can answer: the mode is one the
/// model has, the length and frame are inside what it publishes, and every frame
/// is inside its own budget. Nothing is resized or dropped on the way out.
fn validate(request: &VideoGenerationRequest, spec: &VideoModelSpec) -> AppResult<VideoInputMode> {
    if request.prompt.trim().is_empty() {
        return Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::InvalidRequest,
            "Video prompt is required",
        ));
    }
    let model = request.target.model();
    let mode = request.task.mode();
    if !spec.supports(mode) {
        return Err(AppError::capability_not_supported(model, mode.label()));
    }
    if !spec.durations_seconds.contains(&request.duration_seconds) {
        return Err(AppError::invalid(format!(
            "{model} generates videos of {} seconds, not {}",
            spec.durations_seconds
                .iter()
                .map(u16::to_string)
                .collect::<Vec<_>>()
                .join(" or "),
            request.duration_seconds
        )));
    }
    // An empty frame list means the API takes the frame from the picture it is
    // given, so there is nothing to check against.
    if !spec.aspect_ratios.is_empty() && !spec.aspect_ratios.contains(&request.aspect_ratio) {
        return Err(AppError::invalid(format!(
            "{model} does not generate {} videos",
            request.aspect_ratio.as_str()
        )));
    }
    let frames = request.task.media();
    let budget = spec.reference_budget(mode);
    let counted = match mode {
        VideoInputMode::ReferenceImages => (1..=budget).contains(&frames.len()),
        _ => frames.len() == budget,
    };
    if !counted {
        return Err(AppError::invalid(format!(
            "{} takes {budget} images; the request carries {}",
            mode.label(),
            frames.len()
        )));
    }
    let limit = usize::try_from(spec.max_bytes_per_image).unwrap_or(usize::MAX);
    match frames.into_iter().find(|frame| frame.png.len() > limit) {
        Some(oversized) => Err(AppError::invalid(format!(
            "A {} byte frame exceeds the {} byte limit of {model}",
            oversized.png.len(),
            spec.max_bytes_per_image,
        ))),
        None => Ok(mode),
    }
}

#[cfg(test)]
mod tests;
