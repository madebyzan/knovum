//! The OpenRouter video request body: which field each picture belongs in.
//!
//! `ai::capabilities::video` has already checked the mode, the frame and the
//! length against the model's catalogued spec, and `providers::reference_delivery`
//! has already put every picture in a form this route reads - `image_url.url`
//! takes an https URL or a `data:` URI. What is left is naming the field each
//! picture belongs in: `frame_images` for the ends of the clip,
//! `input_references` for a set that steers it without pinning either end.

use serde_json::{json, Value};

use crate::ai::contracts::{MediaReference, VideoGenerationInput, VideoTaskInput};
use crate::foundation::app_error::AppResult;

/// `frame_images[].frame_type` is a closed pair, and each end may be pinned once.
const FIRST_FRAME: &str = "first_frame";
const LAST_FRAME: &str = "last_frame";

pub(crate) fn submission_payload(model: &str, req: &VideoGenerationInput) -> AppResult<Value> {
    let mut body = json!({
        "model": model,
        "prompt": req.prompt,
        // Whole seconds, inside the lengths this model publishes.
        "duration": req.duration_seconds,
        "aspect_ratio": req.aspect_ratio.as_str(),
    });
    match &req.task {
        // Nothing pins the clip: the words and the frame decide it.
        VideoTaskInput::TextToVideo => {}
        VideoTaskInput::ImageToVideo { first_frame } => {
            body["frame_images"] = Value::Array(vec![media_part(first_frame, Some(FIRST_FRAME))]);
        }
        // Both ends are labelled. Two unlabelled items would leave the endpoint
        // to decide which picture closes the clip.
        VideoTaskInput::FirstLastFrame {
            first_frame,
            last_frame,
        } => {
            body["frame_images"] = Value::Array(vec![
                media_part(first_frame, Some(FIRST_FRAME)),
                media_part(last_frame, Some(LAST_FRAME)),
            ]);
        }
        // A reference set steers the clip without pinning either end, so it
        // travels in `input_references`, which takes no `frame_type`.
        VideoTaskInput::ReferenceImages { images } => {
            body["input_references"] =
                Value::Array(images.iter().map(|image| media_part(image, None)).collect());
        }
    }
    Ok(body)
}

/// One picture, in the media-part shape every OpenRouter route shares. A frame
/// says which end of the clip it pins; a reference does not.
fn media_part(reference: &MediaReference, frame_type: Option<&str>) -> Value {
    let mut part = json!({
        "type": "image_url",
        "image_url": { "url": reference.as_location() },
    });
    if let Some(frame_type) = frame_type {
        part["frame_type"] = json!(frame_type);
    }
    part
}
