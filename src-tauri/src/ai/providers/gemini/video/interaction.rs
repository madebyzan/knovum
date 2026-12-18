//! The interaction resource, as the Interactions API returns it.
//!
//! A background submit and every later poll answer with the same resource, so one
//! shape covers both reads. The clip is in `steps[].content[]` where
//! `type == "video"` (§6.10) — `interaction.output_video` is an SDK convenience
//! that REST does not fill, so it is deliberately not read here.

use serde::Deserialize;

use crate::ai::contracts::VideoGenerationStatus;
use crate::ai::transport::response;
use crate::foundation::app_error::{AppError, AppResult};

/// The prefix `providers::video_materialize` recognises as pixels, and the media
/// type §6.10 names for the clip it returns.
const CLIP_DATA_PREFIX: &str = "data:video/mp4;base64,";

#[derive(Deserialize)]
pub(crate) struct InteractionResource {
    #[serde(default)]
    id: Option<String>,
    #[serde(default)]
    status: Option<String>,
    #[serde(default)]
    error: Option<InteractionError>,
    #[serde(default)]
    steps: Vec<InteractionStep>,
}

#[derive(Deserialize)]
struct InteractionError {
    #[serde(default)]
    message: Option<String>,
}

#[derive(Deserialize)]
struct InteractionStep {
    #[serde(default)]
    content: Vec<InteractionContent>,
}

#[derive(Deserialize)]
struct InteractionContent {
    #[serde(rename = "type")]
    kind: String,
    #[serde(default)]
    data: Option<String>,
    #[serde(default)]
    uri: Option<String>,
}

impl InteractionResource {
    /// One status-checked read of a resource. A non-2xx answer carries the
    /// vendor's own error text, which is what tells a person to fix a key or a
    /// quota, so it becomes the failure message instead of a status code.
    pub(crate) async fn read(reply: reqwest::Response, limit: usize) -> AppResult<Self> {
        if !reply.status().is_success() {
            return Err(AppError::new(
                crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
                response::read_text(reply).await?,
            ));
        }
        response::read_json(reply, limit).await
    }

    /// The id a background interaction is polled by (`{"id": "v1_…"}`, §6.4).
    pub(crate) fn handle(self) -> AppResult<String> {
        self.id.ok_or_else(|| {
            AppError::new(
                crate::foundation::app_error::AppErrorCode::InvalidResponse,
                "Gemini returned an interaction with no id",
            )
        })
    }

    pub(crate) fn generation_status(self) -> AppResult<VideoGenerationStatus> {
        // §6.4 publishes `completed` as the name a poll stops on and no other
        // status word at all. A resource that reports a stopped run — by status
        // name, or by carrying the error envelope it would answer a failed
        // request with — is finished, so it ends here with the vendor's reason
        // rather than burning the 60-minute bound the capability enforces.
        let stopped = matches!(self.status.as_deref(), Some("failed") | Some("cancelled"))
            || self.error.is_some();
        if stopped {
            return Ok(VideoGenerationStatus::Failed {
                error_message: self.failure_reason(),
            });
        }
        if self.status.as_deref() == Some("completed") {
            let video_url = self.clip().ok_or_else(|| {
                AppError::new(
                    crate::foundation::app_error::AppErrorCode::InvalidResponse,
                    "Gemini interaction completed with no video step",
                )
            })?;
            return Ok(VideoGenerationStatus::Succeeded { video_url });
        }
        // Nothing else is documented to mean, and no progress percentage comes
        // with it (§6), so the stage text is all the person is told.
        Ok(VideoGenerationStatus::Processing { progress_pct: None })
    }

    /// The clip in the form `output::materialize` reads: the inline base64 this
    /// adapter asks for, or the URI to fetch with `result_download_headers`.
    fn clip(&self) -> Option<String> {
        let video = self
            .steps
            .iter()
            .flat_map(|step| &step.content)
            .find(|content| content.kind == "video")?;
        Some(match &video.data {
            Some(base64) => format!("{CLIP_DATA_PREFIX}{base64}"),
            None => video.uri.clone()?,
        })
    }

    /// The guide publishes no failure body for an interaction, so the vendor's
    /// text is used exactly as it arrives, with the status word behind it so a
    /// stopped run never reports an empty reason.
    fn failure_reason(&self) -> String {
        let message = self
            .error
            .as_ref()
            .and_then(|error| error.message.as_deref());
        match (message, self.status.as_deref()) {
            (Some(message), _) => message.to_string(),
            (None, Some(status)) => format!("Gemini interaction {status}"),
            (None, None) => "Gemini interaction failed".to_string(),
        }
    }
}
