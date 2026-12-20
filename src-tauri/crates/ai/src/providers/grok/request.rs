//! The xAI video request body: which field each kind of picture belongs in.
//!
//! Every image field is the same `{ "url": … }` object, and `url` takes an https
//! URL, a `data:` URI or a Files API id, so a reference travels in the form
//! `reference_delivery` already chose. The mode, the length and the frame have
//! been checked against the model's catalogued spec; what is left is naming the
//! fields, and refusing a variant the chosen model has no field for.

use serde_json::{json, Value};

use crate::contracts::{MediaReference, VideoGenerationInput, VideoTaskInput};
use knovum_foundation_core::app_error::{AppError, AppResult};

pub(super) fn generation_payload(model: &str, req: &VideoGenerationInput) -> AppResult<Value> {
    let mut body = json!({
        "model": model,
        "prompt": req.prompt,
        // Whole seconds, inside the span the catalog published for this model.
        "duration": req.duration_seconds,
    });
    match &req.task {
        // Nothing pins the clip, so the frame asked for is the only cue.
        VideoTaskInput::TextToVideo => {
            body["aspect_ratio"] = json!(req.aspect_ratio.as_str());
        }
        // An input picture decides the shape: the API derives the ratio from it
        // and ignores `aspect_ratio` for image-to-video.
        VideoTaskInput::ImageToVideo { first_frame } => {
            body["image"] = image_input(first_frame);
        }
        VideoTaskInput::FirstLastFrame {
            first_frame,
            last_frame,
        } => {
            // `last_frame` exists on the 1.5 family only: the classic model
            // rejects it, and 1.5 Lite carries no anchor fields. Silently
            // sending just the first frame would answer a different question.
            if !accepts_last_frame(model) {
                return Err(AppError::capability_not_supported(
                    model,
                    req.task.mode().label(),
                ));
            }
            body["image"] = image_input(first_frame);
            body["last_frame"] = image_input(last_frame);
        }
        VideoTaskInput::ReferenceImages { images } => {
            // All of them: the set steers the clip, so it is not reducible to
            // one representative.
            body["reference_images"] = Value::Array(images.iter().map(image_input).collect());
        }
    }
    Ok(body)
}

/// `image`, `last_frame` and each `reference_images[]` entry are the same shape;
/// only the field they sit in differs.
fn image_input(reference: &MediaReference) -> Value {
    json!({ "url": reference.as_location() })
}

/// The ids that document a pinned last frame, which is the `-1.5` family minus
/// the `-lite` member that dropped the anchor fields with its price.
fn accepts_last_frame(model: &str) -> bool {
    model.contains("-1.5") && !model.contains("-lite")
}
