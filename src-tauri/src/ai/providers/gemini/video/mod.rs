//! The video surface of the Gemini API: the Interactions resource, which is the
//! only way this API generates video now.
//!
//! Google shut every Veo id down here — the `veo-3.1-*-generate-preview` family
//! on 2026-10-22 and `veo-3.0*` on 2026-06-30 — and the surviving
//! `veo-3.1-*-generate-001` ids live on Vertex / Gemini Enterprise Agent
//! Platform only, under a different host, OAuth instead of `x-goog-api-key`,
//! `:fetchPredictOperation` instead of an operation poll, and
//! `response.videos[].gcsUri` instead of a generated sample (google.md §0, §1,
//! §4). What answers the configured Gemini API endpoint today is
//! `gemini-omni-1.2-flash` through `POST /interactions` (§6), so one protocol is
//! implemented here: a background interaction, polled by its id, whose clip
//! `capabilities::video` materialises into a Space asset.

use futures::future::BoxFuture;
use reqwest::header::{HeaderMap, HeaderValue};
use tokio_util::sync::CancellationToken;

use crate::ai::{
    contracts::{
        GeneratedVideo, MediaForm, VideoGenerationCapability, VideoGenerationInput,
        VideoGenerationStageCallback, VideoGenerationStatus, VideoGenerationSubmission,
    },
    transport::{http_client, response, validate_endpoint, SecurityContext},
};
use crate::foundation::app_error::{AppError, AppResult};
use crate::foundation::public_network::same_origin;

pub(super) mod interaction;
pub(super) mod request;

/// An id length Google has ever put in a resource name. The bound is here so a
/// hostile resource cannot lengthen a request line without limit.
const MAX_INTERACTION_ID_BYTES: usize = 4096;

/// The Omni adapter for `POST {endpoint}/interactions`.
pub struct GeminiVideoAdapter;

impl VideoGenerationCapability for GeminiVideoAdapter {
    /// The picture block the Omni guide shows carries base64 in `data` (§6.5,
    /// §6.9): the `uri` form it documents is a Files API upload rather than the
    /// user's object storage, and a public HTTPS URL is documented for Gemini
    /// media generally but never for this model. Inline is also the form the
    /// catalogued per-picture byte budget was derived against.
    fn reference_forms(&self) -> &'static [MediaForm] {
        &[MediaForm::InlineBase64]
    }

    fn submit<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
    ) -> BoxFuture<'a, AppResult<VideoGenerationSubmission>> {
        Box::pin(async move {
            let api_key = ctx.require_api_key()?;
            let payload = request::submission_payload(&ctx.model, req)?;

            // An interaction is a resource, not a `models/<id>` verb: the model
            // travels in the body (§6.1).
            let endpoint = ctx.endpoint.trim_end_matches('/');
            let reply = http_client()
                .post(format!("{endpoint}/interactions"))
                .header("x-goog-api-key", api_key)
                .header("Content-Type", "application/json")
                .json(&payload)
                .send()
                .await
                .map_err(response::provider_error)?;
            // `background: true` answers with the handle, not the clip, so this
            // read stays inside the control-body cap.
            let submitted =
                interaction::InteractionResource::read(reply, response::MAX_CONTROL_JSON_BYTES)
                    .await?;
            let interaction_id = submitted.handle()?;
            // Checked before it is kept as the operation id every later poll is
            // built from, because it comes back from the provider.
            interaction_url(&ctx.endpoint, &interaction_id)?;

            Ok(VideoGenerationSubmission {
                operation_id: interaction_id,
                provider: "gemini".to_string(),
                model: ctx.model.clone(),
            })
        })
    }

    fn status<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        interaction_id: &'a str,
    ) -> BoxFuture<'a, AppResult<VideoGenerationStatus>> {
        Box::pin(async move {
            let api_key = ctx.require_api_key()?;
            let reply = http_client()
                // The id was checked when the interaction was submitted, and is
                // checked again here because `status` is also callable with one
                // read back from a persisted run.
                .get(interaction_url(&ctx.endpoint, interaction_id)?)
                .header("x-goog-api-key", api_key)
                .send()
                .await
                .map_err(response::provider_error)?;
            // A completed interaction answers with the clip inline even when URI
            // delivery was asked for (§6.10), so this read takes the
            // media-sized body cap rather than the control one.
            let interaction =
                interaction::InteractionResource::read(reply, response::MAX_IMAGE_JSON_BYTES)
                    .await?;
            interaction.generation_status()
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
        // A clip returned as a `files/…:download` URL is authenticated with the
        // API key, which is the header §6.10 documents beside `?key=`.
        if same_origin(url, &validate_endpoint(&ctx.endpoint)?) {
            headers.insert(
                "x-goog-api-key",
                HeaderValue::from_str(ctx.require_api_key()?).map_err(|_| {
                    AppError::invalid("Gemini API key is not a valid request header")
                })?,
            );
        }
        Ok(headers)
    }
}

/// The interaction id comes back from the provider, so it is checked before it
/// is pasted into a URL: one path segment under the configured API origin, and
/// nothing that can carry a query, a fragment or a new authority.
pub(super) fn interaction_url(endpoint: &str, id: &str) -> AppResult<reqwest::Url> {
    if id.is_empty()
        || id.len() > MAX_INTERACTION_ID_BYTES
        || matches!(id, "." | "..")
        || !id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.'))
    {
        return Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::InvalidResponse,
            "Gemini returned an invalid interaction id",
        ));
    }
    let base = validate_endpoint(endpoint)?;
    if base.query().is_some() || base.fragment().is_some() {
        return Err(AppError::invalid(
            "Gemini API endpoint cannot contain a query or fragment",
        ));
    }
    reqwest::Url::parse(&format!(
        "{}/interactions/{id}",
        base.as_str().trim_end_matches('/')
    ))
    .map_err(|error| {
        AppError::new(
            crate::foundation::app_error::AppErrorCode::InvalidResponse,
            error.to_string(),
        )
    })
}
