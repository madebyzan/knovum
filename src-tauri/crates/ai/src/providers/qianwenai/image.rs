//! Image generation through the QianwenAI gateway.
//!
//! That gateway mirrors the DashScope native AIGC paths, request bodies, async
//! header and task polling verbatim behind a single global root, so this adapter
//! reads the same endpoint table the DashScope image adapters do instead of
//! keeping a second copy that could drift. The round trip belongs to `image_task`.

use futures::future::BoxFuture;
use tokio_util::sync::CancellationToken;

use super::image_task::execute_submission;
use crate::{
    contracts::{GeneratedImage, ImageGenerationCapability, ImageGenerationInput, MediaForm},
    providers::dashscope::image::protocol as image_protocol,
    transport::SecurityContext,
};
use knovum_foundation_core::app_error::AppResult;

pub struct QianwenAiImageAdapter;

impl ImageGenerationCapability for QianwenAiImageAdapter {
    /// Every Alibaba image field reads a public URL, an `oss://` temporary URL
    /// or a base64 data URI, so either delivered form is one the API takes.
    fn reference_forms(&self) -> &'static [MediaForm] {
        &[MediaForm::PublicUrl, MediaForm::InlineBase64]
    }

    fn generate<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a ImageGenerationInput,
        cancellation: &'a CancellationToken,
    ) -> BoxFuture<'a, AppResult<GeneratedImage>> {
        Box::pin(async move {
            let submission = image_protocol::create_image_request(&ctx.model, req)?;
            let (bytes, revised_prompt) = execute_submission(ctx, submission, cancellation).await?;
            Ok(GeneratedImage {
                bytes,
                provider: ctx.provider.clone(),
                model: ctx.model.clone(),
                revised_prompt,
            })
        })
    }
}

#[cfg(test)]
#[path = "tests/image.rs"]
mod tests;
