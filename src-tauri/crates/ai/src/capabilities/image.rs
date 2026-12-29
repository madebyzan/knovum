use tokio_util::sync::CancellationToken;

use crate::{
    contracts::ModelExecutionTarget,
    contracts::{
        GeneratedImage, ImageAspectRatio, ImageGenerationInput, ImageInputMode, ImageReference,
    },
    models::spec::{self, ImageModelSpec, ModelSpec},
    providers::{reference_delivery, resolve_image_capability},
    transport::SecurityContext,
};
use knovum_foundation::app_error::{AppError, AppResult};

#[derive(Debug)]
pub struct ImageGenerationRequest {
    pub target: ModelExecutionTarget,
    pub prompt: String,
    /// The frame the user asked for. A request built from pixels asks for none:
    /// the attached picture decides the frame.
    pub aspect_ratio: Option<ImageAspectRatio>,
    pub resolution: Option<String>,
    pub quality: Option<String>,
    /// Pixels the model must see, already rendered by the caller.
    pub references: Vec<ImageReference>,
}

/// The spec of the model a request would run on, so a caller offers only what
/// that model accepts instead of discovering a limit through a failed request.
pub fn model_spec(target: &ModelExecutionTarget) -> AppResult<ModelSpec> {
    spec::of_target(target)
}

/// Whether the configured model reads an attached picture, which is what a
/// remote image operation needs.
pub fn accepts_reference(target: &ModelExecutionTarget) -> bool {
    spec::of_target(target)
        .ok()
        .and_then(|spec| spec.image)
        .is_some_and(|image| image.supports(ImageInputMode::ImageToImage))
}

pub async fn generate(
    request: ImageGenerationRequest,
    cancellation: &CancellationToken,
) -> AppResult<GeneratedImage> {
    let image_generation =
        resolve_image_capability(request.target.provider()).ok_or_else(|| {
            AppError::capability_not_supported(request.target.provider(), "image generation")
        })?;
    let spec = model_spec(&request.target)?.image.ok_or_else(|| {
        AppError::capability_not_supported(request.target.model(), "image generation")
    })?;
    let (resolution, quality) = validate(&request, &spec)?;

    let references = reference_delivery::deliver(
        request.references,
        image_generation.reference_forms(),
        request.target.allows_public_media_upload(),
        cancellation,
    )
    .await?;
    let ctx = SecurityContext::from_target(&request.target).await?;
    let req = ImageGenerationInput {
        prompt: request.prompt,
        aspect_ratio: request.aspect_ratio,
        resolution,
        quality,
        references,
    };
    // The token lets an adapter abort uploads and polling; the select guarantees
    // the Run stops waiting even for an adapter that cannot interrupt a request.
    tokio::select! {
        _ = cancellation.cancelled() => Err(AppError::cancelled("Image generation was cancelled")),
        generated_image = image_generation.generate(&ctx, &req, cancellation) => generated_image,
    }
}

/// The request must be one the configured model can answer: the mode it asks for
/// is a mode the model has, the frame is one the model honours, and every
/// picture is inside the model's own budget.
fn validate(
    request: &ImageGenerationRequest,
    spec: &ImageModelSpec,
) -> AppResult<(Option<String>, Option<String>)> {
    if request.prompt.trim().is_empty() {
        return Err(AppError::new(
            knovum_foundation::app_error::AppErrorCode::InvalidRequest,
            "Image prompt is required",
        ));
    }
    let model = request.target.model();
    let mode = ImageInputMode::of(request.references.len());
    if !spec.supports(mode) {
        return Err(AppError::capability_not_supported(model, mode.label()));
    }
    match request.aspect_ratio {
        Some(ratio) if !spec.aspect_ratios.contains(&ratio) => {
            return Err(AppError::invalid(format!(
                "{model} does not generate {} images",
                ratio.as_str()
            )))
        }
        // Words alone decide the picture, so the words have to carry its frame.
        None if mode == ImageInputMode::TextToImage => {
            return Err(AppError::new(
                knovum_foundation::app_error::AppErrorCode::InvalidRequest,
                "A text-to-image request needs an aspect ratio",
            ))
        }
        _ => {}
    }
    let resolution = super::resolve_declared_tier(
        model,
        "resolution",
        spec.resolutions.as_deref(),
        spec.default_resolution.as_deref(),
        request.resolution.as_deref(),
    )?;
    let quality = super::resolve_declared_tier(
        model,
        "quality",
        spec.qualities.as_deref(),
        spec.default_quality.as_deref(),
        request.quality.as_deref(),
    )?;
    if request.references.len() > usize::from(spec.max_reference_images) {
        return Err(AppError::invalid(format!(
            "{model} accepts at most {} reference images",
            spec.max_reference_images
        )));
    }
    let limit = usize::try_from(spec.max_bytes_per_image).unwrap_or(usize::MAX);
    match request
        .references
        .iter()
        .find(|reference| reference.png.len() > limit)
    {
        Some(oversized) => Err(AppError::invalid(format!(
            "A {} byte reference image exceeds the {} byte limit of {model}",
            oversized.png.len(),
            spec.max_bytes_per_image,
        ))),
        None => Ok((resolution, quality)),
    }
}
