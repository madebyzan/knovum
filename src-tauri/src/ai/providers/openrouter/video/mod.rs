//! The OpenRouter video job: one async `/videos` route, the job it returns and
//! the key-authenticated copy of the result.

use futures::future::BoxFuture;
use reqwest::header::{HeaderMap, HeaderValue, AUTHORIZATION};
use reqwest::Method;
use serde::Deserialize;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use super::endpoint;
use crate::ai::{
    contracts::{
        GeneratedVideo, VideoGenerationCapability, VideoGenerationInput,
        VideoGenerationStageCallback, VideoGenerationStatus, VideoGenerationSubmission,
    },
    transport::{http_client, response, validate_endpoint, SecurityContext},
};
use crate::foundation::app_error::{AppError, AppResult};
use crate::foundation::public_network::same_origin;

pub(super) mod request;

pub struct OpenRouterVideoAdapter;

#[derive(Deserialize)]
struct SubmissionResponse {
    id: String,
}

#[derive(Deserialize)]
pub(super) struct JobStatusResponse {
    status: String,
    #[serde(default)]
    unsigned_urls: Vec<String>,
    #[serde(default)]
    urls: Vec<String>,
    #[serde(default)]
    error: Option<Value>,
}

impl VideoGenerationCapability for OpenRouterVideoAdapter {
    fn submit<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
    ) -> BoxFuture<'a, AppResult<VideoGenerationSubmission>> {
        Box::pin(async move {
            let secret = ctx.require_api_key()?;
            let url = format!("{}/videos", endpoint(&ctx.endpoint));
            let body = request::submission_payload(&ctx.model, req)?;

            let submission = openrouter_request(Method::POST, url, secret)
                .json(&body)
                .send()
                .await
                .map_err(response::provider_error)?
                .error_for_status()
                .map_err(response::provider_error)?;
            let submission: SubmissionResponse =
                response::read_json(submission, response::MAX_CONTROL_JSON_BYTES).await?;

            Ok(VideoGenerationSubmission {
                operation_id: submission.id,
                provider: ctx.provider.clone(),
                model: ctx.model.clone(),
            })
        })
    }

    fn status<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        operation_id: &'a str,
    ) -> BoxFuture<'a, AppResult<VideoGenerationStatus>> {
        Box::pin(async move {
            let secret = ctx.require_api_key()?;
            let url = format!("{}/videos/{operation_id}", endpoint(&ctx.endpoint));
            let query = openrouter_request(Method::GET, url, secret)
                .send()
                .await
                .map_err(response::provider_error)?
                .error_for_status()
                .map_err(response::provider_error)?;
            let job: JobStatusResponse =
                response::read_json(query, response::MAX_CONTROL_JSON_BYTES).await?;
            parse_status(job)
        })
    }

    fn generate<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
        cancellation: &'a CancellationToken,
        stage: VideoGenerationStageCallback<'a>,
    ) -> BoxFuture<'a, AppResult<GeneratedVideo>> {
        Box::pin(async move {
            crate::ai::providers::video_materialize::materialize(
                self,
                ctx,
                req,
                cancellation,
                stage,
            )
            .await
        })
    }

    fn result_download_headers(
        &self,
        ctx: &SecurityContext,
        url: &reqwest::Url,
    ) -> AppResult<HeaderMap> {
        let mut headers = HeaderMap::new();
        // Completed jobs may only expose unsigned OpenRouter content URLs,
        // which are fetched with the same key used for polling.
        if same_origin(url, &validate_endpoint(&ctx.endpoint)?) {
            headers.insert(
                AUTHORIZATION,
                HeaderValue::from_str(&format!("Bearer {}", ctx.require_api_key()?)).map_err(
                    |_| AppError::invalid("OpenRouter API key is not a valid request header"),
                )?,
            );
        }
        Ok(headers)
    }
}

/// A status the vendor does not publish is a protocol error rather than a
/// failure of the job, so the run stops with the response it actually got.
pub(super) fn parse_status(job: JobStatusResponse) -> AppResult<VideoGenerationStatus> {
    match job.status.as_str() {
        "pending" => Ok(VideoGenerationStatus::Pending { progress_pct: None }),
        "in_progress" => Ok(VideoGenerationStatus::Processing { progress_pct: None }),
        "completed" => {
            // The unsigned `/content` URL needs this key and lives as long as
            // the stored output; a signed URL is the fallback, not the choice.
            let video_url = job
                .unsigned_urls
                .into_iter()
                .chain(job.urls)
                .next()
                .ok_or_else(|| {
                    AppError::new(
                        crate::foundation::app_error::AppErrorCode::InvalidResponse,
                        "OpenRouter video job completed without an output URL",
                    )
                })?;
            Ok(VideoGenerationStatus::Succeeded { video_url })
        }
        "failed" => {
            let error_message = job
                .error
                .as_ref()
                .and_then(|error| {
                    error
                        .as_str()
                        .or_else(|| error.get("message").and_then(Value::as_str))
                })
                .unwrap_or("OpenRouter video generation failed")
                .to_string();
            Ok(VideoGenerationStatus::Failed { error_message })
        }
        other => Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::InvalidResponse,
            format!("OpenRouter returned an unknown video status: {other}"),
        )),
    }
}

fn openrouter_request(method: Method, url: String, secret: &str) -> reqwest::RequestBuilder {
    http_client()
        .request(method, url)
        .bearer_auth(secret)
        .header("HTTP-Referer", "https://knovum.space")
        .header("X-Title", "Knovum")
}
