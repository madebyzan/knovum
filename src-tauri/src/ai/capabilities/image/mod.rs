use tokio_util::sync::CancellationToken;

use crate::ai::{
    contracts::{GeneratedImage, ImageGenerationInput, ImageModelSpec, ImageReference, ImageReferenceSupport, ImageTaskInput},
    models::ModelExecutionTarget,
    providers::resolve_provider,
    transport::SecurityContext,
};
use crate::foundation::app_error::{AppError, AppResult};

const MAX_TOTAL_REFERENCE_BYTES: usize = 64 * 1024 * 1024;

#[derive(Debug)]
pub struct ImageGenerationRequest {
    pub target: ModelExecutionTarget,
    pub prompt: String,
    /// The frame the user asked for. A request built from pixels asks for none:
    /// the attached image decides the frame.
    pub aspect_ratio: Option<String>,
    /// Operation-specific pixels already rendered by the caller.
    pub input: ImageTaskInput,
}

/// What the configured model accepts alongside the prompt, if anything. Callers
/// render within this budget instead of discovering a provider limit through a
/// failed request.
pub fn reference_support(target: &ModelExecutionTarget) -> Option<ImageReferenceSupport> {
    resolve_provider(target.model_provider_kind().ok()?)
        .as_image_generation()?
        .reference_support(target.provider(), target.model())
}

pub async fn generate(
    request: ImageGenerationRequest,
    cancellation: &CancellationToken,
) -> AppResult<GeneratedImage> {
    let kind = request.target.model_provider_kind()?;
    let provider = resolve_provider(kind);
    let image_generation = provider.as_image_generation().ok_or_else(|| {
        AppError::capability_not_supported(request.target.provider(), "image generation")
    })?;
    let spec = image_generation
        .model_spec(request.target.provider(), request.target.model())
        .ok_or_else(|| {
            AppError::capability_not_supported(
                request.target.provider(),
                "the requested image model",
            )
        })?;
    validate(&request, &spec)?;

    let ctx = SecurityContext::from_target(&request.target).await?;
    let req = ImageGenerationInput {
        prompt: request.prompt,
        aspect_ratio: request.aspect_ratio,
        input: request.input,
    };
    // The token lets an adapter abort uploads and polling; the select guarantees
    // the Run stops waiting even for an adapter that cannot interrupt a request.
    tokio::select! {
        _ = cancellation.cancelled() => Err(AppError::cancelled("Image generation was cancelled")),
        generated_image = image_generation.generate(&ctx, &req, cancellation) => generated_image,
    }
}

/// The request must be one the configured model can answer: words need a frame,
/// pixels need a model that reads them, and the budget is the model's own.
fn validate(request: &ImageGenerationRequest, spec: &ImageModelSpec) -> AppResult<()> {
    if request.prompt.trim().is_empty() {
        return Err(AppError::new("invalid_request", "Image prompt is required"));
    }
    spec.validate_input(&request.input, request.aspect_ratio.as_deref())
        .map_err(AppError::invalid)?;

    let mut total_reference_bytes = 0usize;
    for reference in request.input.references() {
        if reference.png.len() > spec.max_bytes_per_image {
            return Err(AppError::invalid(format!(
                "A {} byte reference image exceeds the {} byte limit of {}",
                reference.png.len(),
                spec.max_bytes_per_image,
                request.target.model(),
            )));
        }
        total_reference_bytes = total_reference_bytes
            .checked_add(reference.png.len())
            .filter(|total| *total <= MAX_TOTAL_REFERENCE_BYTES)
            .ok_or_else(|| {
                AppError::invalid("Reference images exceed the 64 MiB aggregate budget")
            })?;
    }
    Ok(())
}
