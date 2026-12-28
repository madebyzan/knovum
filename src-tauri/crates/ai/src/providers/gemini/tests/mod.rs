//! The wire facts of the Gemini API: the Omni body one input mode produces, and
//! the interaction resource a poll answers with.

mod image;
mod video;
mod video_protocol;

use serde_json::Value;

use super::video::interaction::InteractionResource;
use super::video::request::submission_payload;
use crate::contracts::{
    MediaReference, VideoAspectRatio, VideoGenerationInput, VideoGenerationStatus, VideoTaskInput,
};
use knovum_foundation::app_error::AppResult;

const MODEL: &str = "gemini-omni-1.2-flash";

fn pixels(label: &str) -> MediaReference {
    MediaReference::DataUri {
        uri: format!("data:image/png;base64,{label}"),
    }
}

fn request(
    seconds: u16,
    aspect_ratio: VideoAspectRatio,
    task: VideoTaskInput<MediaReference>,
) -> VideoGenerationInput {
    VideoGenerationInput {
        prompt: "a lighthouse in fog".to_string(),
        aspect_ratio,
        duration_seconds: seconds,
        resolution: None,
        audio: None,
        task,
    }
}

/// The body one length, frame and mode submit, or the caller's own refusal.
fn payload_at(seconds: u16, task: VideoTaskInput<MediaReference>) -> Value {
    submission_payload(MODEL, &request(seconds, VideoAspectRatio::Widescreen, task))
        .expect("payload")
}

fn payload(task: VideoTaskInput<MediaReference>) -> Value {
    payload_at(10, task)
}

fn task_of(body: &Value) -> &str {
    body["generation_config"]["video_config"]["task"]
        .as_str()
        .expect("task")
}

/// The state one interaction resource answers with.
fn status_of(resource: Value) -> AppResult<VideoGenerationStatus> {
    resource_from(resource).generation_status()
}

fn resource_from(resource: Value) -> InteractionResource {
    serde_json::from_value(resource).expect("interaction resource")
}

/// The clip a completed interaction carries.
fn clip_of(resource: Value) -> String {
    match status_of(resource).expect("status") {
        VideoGenerationStatus::Succeeded { video_url } => video_url,
        other => panic!("expected a completed interaction, got {other:?}"),
    }
}

/// The reason a stopped interaction reports.
fn reason_of(resource: Value) -> String {
    match status_of(resource).expect("status") {
        VideoGenerationStatus::Failed { error_message } => error_message,
        other => panic!("expected a stopped interaction, got {other:?}"),
    }
}
