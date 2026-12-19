//! The task round trip behind an asynchronous Alibaba image path.
//!
//! The path, the header and the body are decided by the protocol table
//! (`image_protocol`); this module owns the submission of one such request, the
//! polling that follows a task, and the download of its result.

use std::time::{Duration, Instant};

use tokio_util::sync::CancellationToken;

use super::super::endpoint;
use super::{operation_protocol as protocol, request::ImageSubmission};
use crate::ai::transport::{http_client, response, SecurityContext};

/// Posts one submission and returns the picture, either straight from a
/// synchronous answer or after polling the task an asynchronous one opens.
pub async fn execute_image_submission(
    ctx: &SecurityContext,
    submission: ImageSubmission,
    cancellation: &CancellationToken,
) -> Result<(Vec<u8>, Option<String>), String> {
    let secret = ctx.require_api_key().map_err(|error| error.to_string())?;
    let endpoint = endpoint(&ctx.endpoint);
    if cancellation.is_cancelled() {
        return Err("Image generation was cancelled".into());
    }
    let mut request = http_client()
        .post(format!("{endpoint}/{}", submission.path))
        .bearer_auth(secret)
        .json(&submission.body);
    // Only a task path takes the header; the synchronous read rejects it.
    if submission.async_header {
        request = request.header("X-DashScope-Async", "enable");
    }
    let response = tokio::select! {
        _ = cancellation.cancelled() => return Err("Image generation was cancelled".into()),
        response = request.send() => response.map_err(provider_error)?,
    };
    let status = response.status();
    let response: protocol::Response =
        response::read_json(response, response::MAX_CONTROL_JSON_BYTES)
            .await
            .map_err(provider_error)?;
    if !status.is_success() {
        return Err(response_error(response.code, response.message));
    }
    let output = response.output.ok_or("DashScope returned no task output")?;
    if let Some((url, revised_prompt)) = protocol::image_location(&output) {
        let bytes = download(url, cancellation).await?;
        return Ok((bytes, revised_prompt));
    }
    let task_id = output.task_id.ok_or("DashScope returned no task ID")?;
    poll(ctx, &endpoint, &task_id, cancellation).await
}

async fn poll(
    ctx: &SecurityContext,
    endpoint: &str,
    task_id: &str,
    cancellation: &CancellationToken,
) -> Result<(Vec<u8>, Option<String>), String> {
    let deadline = Instant::now() + Duration::from_secs(300);
    loop {
        if Instant::now() >= deadline {
            return Err("DashScope image generation timed out".into());
        }
        tokio::select! {
            _ = cancellation.cancelled() => return Err("Image generation was cancelled".into()),
            _ = tokio::time::sleep(Duration::from_secs(2)) => {}
        }
        let response = http_client()
            .get(format!("{endpoint}/tasks/{task_id}"))
            .bearer_auth(ctx.require_api_key().map_err(|error| error.to_string())?)
            .send()
            .await
            .map_err(provider_error)?
            .error_for_status()
            .map_err(provider_error)?;
        let response: protocol::Response =
            response::read_json(response, response::MAX_CONTROL_JSON_BYTES)
                .await
                .map_err(provider_error)?;
        let output = response
            .output
            .ok_or_else(|| response_error(response.code, response.message))?;
        match output.task_status.as_deref() {
            Some("SUCCEEDED") => {
                let (url, revised_prompt) =
                    protocol::image_location(&output).ok_or("DashScope returned no image URL")?;
                let bytes = download(url, cancellation).await?;
                return Ok((bytes, revised_prompt));
            }
            Some("PENDING" | "RUNNING") => continue,
            _ => return Err(response_error(output.code, output.message)),
        }
    }
}

async fn download(url: &str, cancellation: &CancellationToken) -> Result<Vec<u8>, String> {
    tokio::select! {
        _ = cancellation.cancelled() => Err("Image generation was cancelled".into()),
        downloaded_image = crate::web_capture::capture_image_bounded(url, 64 * 1024 * 1024, "aliyuncs.com") => {
            downloaded_image.map(|(_, _, bytes)| bytes)
        }
    }
}

/// The failure a rejected request reports, in the words both image transports
/// use for one.
pub(super) fn response_error(code: Option<String>, message: Option<String>) -> String {
    format!(
        "DashScope image generation failed: {} - {}",
        code.as_deref().unwrap_or("unknown"),
        message.as_deref().unwrap_or("request failed")
    )
}

fn provider_error(error: impl std::fmt::Display) -> String {
    error.to_string()
}
