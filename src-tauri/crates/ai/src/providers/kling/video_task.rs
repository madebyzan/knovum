//! One video task onto the Kling path and fields that name its intent.
//!
//! The shared layer already refused a mode, a frame, a length or a picture budget
//! the model's spec does not publish, and delivered every picture in the form
//! this API takes, so all that is left is translation. Two vendor facts shape the
//! JSON: `duration` is a string on the video endpoints, and the field that
//! selects the version is `model_name` — the docs say a request that still sends
//! `model` is read as an empty `model_name`, which means the first generation
//! rather than the one the person configured.

use serde_json::{json, Value};

use super::{omni_family, picture_value};
use crate::contracts::{MediaReference, VideoGenerationInput, VideoTaskInput};
use knovum_foundation_core::app_error::{AppError, AppResult};

/// The path under `/v1/videos` that creates the task, and its body. The path
/// belongs in the operation id because Kling queries each path on its own.
pub(super) fn create(
    model: &str,
    request: &VideoGenerationInput,
) -> AppResult<(&'static str, Value)> {
    if omni_family(model) {
        return Ok(("omni-video", omni_body(model, request)?));
    }
    classic_request(model, request)
}

/// `text2video` and `image2video` are separate paths, and only `text2video`
/// takes a ratio: `image2video` builds the clip on the frame of the picture it
/// is given, which is why a frame request carries one in `image`.
fn classic_request(
    model: &str,
    request: &VideoGenerationInput,
) -> AppResult<(&'static str, Value)> {
    let mut body = task_body(model, request);
    Ok(match &request.task {
        VideoTaskInput::TextToVideo => {
            body["aspect_ratio"] = json!(request.aspect_ratio.as_str());
            ("text2video", body)
        }
        VideoTaskInput::ImageToVideo { first_frame } => {
            body["image"] = json!(picture_value(first_frame)?);
            ("image2video", body)
        }
        VideoTaskInput::FirstLastFrame {
            first_frame,
            last_frame,
        } => {
            body["image"] = json!(picture_value(first_frame)?);
            body["image_tail"] = json!(picture_value(last_frame)?);
            ("image2video", body)
        }
        // This family reads the two frames it names and no list of pictures, so
        // there is no field a reference set could travel in.
        VideoTaskInput::ReferenceImages { .. } => {
            return Err(AppError::capability_not_supported(
                model,
                request.task.mode().label(),
            ));
        }
    })
}

/// `omni-video` takes every picture in one `image_list` and names a frame's role
/// on its entry, which is how a first frame, a last frame and a set of loose
/// references stay distinct once they are on the wire.
fn omni_body(model: &str, request: &VideoGenerationInput) -> AppResult<Value> {
    let mut body = task_body(model, request);
    let mut image_list = Vec::new();
    match &request.task {
        VideoTaskInput::TextToVideo => body["aspect_ratio"] = json!(request.aspect_ratio.as_str()),
        VideoTaskInput::ImageToVideo { first_frame } => {
            image_list.push(image_entry(first_frame, Some("first_frame"))?);
        }
        VideoTaskInput::FirstLastFrame {
            first_frame,
            last_frame,
        } => {
            image_list.push(image_entry(first_frame, Some("first_frame"))?);
            image_list.push(image_entry(last_frame, Some("end_frame"))?);
        }
        VideoTaskInput::ReferenceImages { images } => {
            // A reference list is not a frame, so the ratio still decides the
            // clip — which the endpoint asks for whenever there is no first frame.
            body["aspect_ratio"] = json!(request.aspect_ratio.as_str());
            for reference in images {
                image_list.push(image_entry(reference, None)?);
            }
        }
    }
    if !image_list.is_empty() {
        body["image_list"] = json!(image_list);
    }
    Ok(body)
}

fn image_entry(reference: &MediaReference, frame_type: Option<&str>) -> AppResult<Value> {
    let mut entry = json!({ "image_url": picture_value(reference)? });
    if let Some(frame_type) = frame_type {
        entry["type"] = json!(frame_type);
    }
    Ok(entry)
}

fn task_body(model: &str, request: &VideoGenerationInput) -> Value {
    json!({
        "model_name": model,
        "prompt": request.prompt,
        "duration": request.duration_seconds.to_string(),
    })
}

/// The task id of a created task. Kling reports a refusal as a 200 body whose
/// `code` is not 0, so the code is read before the id.
pub(super) fn created_task_id(submission: &Value) -> AppResult<String> {
    if submission["code"].as_i64().unwrap_or_default() != 0 {
        return Err(AppError::new(
            knovum_foundation_core::app_error::AppErrorCode::ProviderRequestFailed,
            submission["message"]
                .as_str()
                .unwrap_or("Kling video submission failed"),
        ));
    }
    submission["data"]["task_id"]
        .as_str()
        .map(ToString::to_string)
        .ok_or_else(|| {
            AppError::new(
                knovum_foundation_core::app_error::AppErrorCode::InvalidResponse,
                "Missing Kling task_id",
            )
        })
}
