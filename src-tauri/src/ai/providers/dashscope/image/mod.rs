//! Image generation through Alibaba Model Studio.
//!
//! The path, the asynchronous header and the body fields one identifier gets are
//! the protocol table's (`protocol`); this file owns the synchronous read,
//! which answers with the picture itself. A submission that opens a task belongs
//! to `operation`, which polls it the way the video models are polled.

mod operation;
mod operation_protocol;
/// The image endpoint table and request bodies belong to this provider because
/// `qianwenai` mirrors them verbatim behind its own root.
pub(crate) mod protocol;
pub(crate) mod request;

use futures::future::BoxFuture;
use tokio_util::sync::CancellationToken;

use self::request::ImageSubmission;
use super::endpoint;
use crate::ai::contracts::{
    GeneratedImage, ImageGenerationCapability, ImageGenerationInput, MediaForm,
};
use crate::ai::transport::{http_client, response, SecurityContext};
use crate::foundation::app_error::{AppError, AppResult};

pub struct DashScopeImageAdapter;

impl ImageGenerationCapability for DashScopeImageAdapter {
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
            let submission = protocol::create_image_request(&ctx.model, req)?;
            // A task path answers with an ID and the picture only once the task
            // succeeds, so it needs the round trip the edits already use.
            let (bytes, revised_prompt) = if submission.async_header {
                operation::execute_image_submission(ctx, submission, cancellation)
                    .await
                    .map_err(provider_failure)?
            } else {
                synchronous_read(ctx, &submission).await?
            };
            Ok(GeneratedImage {
                bytes,
                provider: ctx.provider.clone(),
                model: ctx.model.clone(),
                revised_prompt,
            })
        })
    }
}

/// The answer of a path that does not open a task, which carries the picture.
async fn synchronous_read(
    ctx: &SecurityContext,
    submission: &ImageSubmission,
) -> AppResult<(Vec<u8>, Option<String>)> {
    let secret = ctx.require_api_key()?;
    let endpoint = endpoint(&ctx.endpoint);
    let generation_response = http_client()
        .post(format!("{endpoint}/{}", submission.path))
        .bearer_auth(secret)
        .json(&submission.body)
        .send()
        .await
        .map_err(response::provider_error)?;

    let status = generation_response.status();
    let payload: operation_protocol::Response =
        response::read_json(generation_response, response::MAX_CONTROL_JSON_BYTES).await?;
    if !status.is_success() {
        return Err(provider_failure(operation::response_error(
            payload.code,
            payload.message,
        )));
    }

    let (url, revised_prompt) = payload
        .output
        .as_ref()
        .and_then(operation_protocol::image_location)
        .ok_or_else(no_picture)?;
    let image_bytes = response::download_image(url).await?;
    Ok((image_bytes, revised_prompt))
}

fn no_picture() -> AppError {
    AppError::new(
        crate::foundation::app_error::AppErrorCode::InvalidResponse,
        "DashScope image response did not contain an image URL",
    )
}

fn provider_failure(message: String) -> AppError {
    AppError::new(
        crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
        message,
    )
}
