//! One video task onto the fields of MiniMax's single video path.
//!
//! `/v1/video_generation` answers every input mode and names the pictures it was
//! given — `first_frame_image`, `last_frame_image`, `subject_reference` — so
//! translating the task is all that is left once the shared layer has checked the
//! mode and delivered the pictures. Two vendor facts shape the body: MiniMax
//! publishes no ratio field (the frame comes from the picture, or from the model
//! when there is none), and `duration` is a number of seconds, not a string.

use serde_json::{json, Value};

use crate::contracts::{VideoGenerationInput, VideoTaskInput};
use knovum_foundation_core::app_error::{AppError, AppResult};

pub(super) fn create(model: &str, request: &VideoGenerationInput) -> AppResult<Value> {
    let mut body = json!({
        "model": model,
        "prompt": request.prompt,
        "duration": request.duration_seconds,
    });
    match &request.task {
        VideoTaskInput::TextToVideo => {}
        VideoTaskInput::ImageToVideo { first_frame } => {
            body["first_frame_image"] = json!(first_frame.as_location());
        }
        VideoTaskInput::FirstLastFrame {
            first_frame,
            last_frame,
        } => {
            body["first_frame_image"] = json!(first_frame.as_location());
            body["last_frame_image"] = json!(last_frame.as_location());
        }
        VideoTaskInput::ReferenceImages { images } => {
            // `subject_reference` is documented as one character subject holding
            // one picture, so a second reference could only be answered by
            // dropping one rather than by sending what was asked for.
            let [reference] = images.as_slice() else {
                return Err(AppError::capability_not_supported(
                    model,
                    request.task.mode().label(),
                ));
            };
            body["subject_reference"] =
                json!([{ "type": "character", "image": [reference.as_location()] }]);
        }
    }
    Ok(body)
}
