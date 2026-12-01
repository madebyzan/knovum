//! The SiliconFlow video request body.
//!
//! The mode, the frame and the length have already been checked against the
//! model's catalogued spec, and every picture has already been delivered in a
//! form this endpoint reads, so this module only names fields.

use serde_json::{json, Value};

use crate::ai::contracts::{MediaReference, VideoGenerationInput, VideoTaskInput};
use crate::foundation::app_error::{AppError, AppResult};

/// `images[].role` is a closed pair of clip ends.
const FIRST_FRAME: &str = "first_frame";
const LAST_FRAME: &str = "last_frame";

/// `negative_prompt` and `image_size` are absent on purpose. The 2026-11-10
/// revision of this API made both "accepted without error but ignored", and a
/// parameter that cannot change the result reads to the next person as one that
/// can, so neither belongs in a request that claims to express the whole task.
pub(crate) fn submission_payload(model: &str, req: &VideoGenerationInput) -> AppResult<Value> {
    let mut body = json!({
        "model": model,
        "prompt": req.prompt,
        // Whole seconds inside the span the catalog published. The platform
        // bills the requested length at submit and refunds a failed job.
        "duration": req.duration_seconds,
    });
    let images = match &req.task {
        // No picture to scale from, so the frame asked for is the shape. It is
        // one of the `ratio` values this endpoint publishes.
        VideoTaskInput::TextToVideo => {
            body["ratio"] = json!(req.aspect_ratio.as_str());
            Vec::new()
        }
        VideoTaskInput::ImageToVideo { first_frame } => vec![image(first_frame, FIRST_FRAME)],
        // Both ends named. This schema's only picture field is the array, and an
        // item without a role is not a request the endpoint describes. Once a
        // picture is supplied the platform scales the clip to its own frame,
        // which is why `ratio` sits in the prompt-only arm and not here.
        VideoTaskInput::FirstLastFrame {
            first_frame,
            last_frame,
        } => vec![
            image(first_frame, FIRST_FRAME),
            image(last_frame, LAST_FRAME),
        ],
        // A reference steers a clip without being an end of it, and `role` names
        // only ends, so there is no field for it. Sending one as a first frame
        // would answer a different question than the one that was asked.
        VideoTaskInput::ReferenceImages { .. } => {
            return Err(AppError::capability_not_supported(
                model,
                req.task.mode().label(),
            ));
        }
    };
    if !images.is_empty() {
        body["images"] = Value::Array(images);
    }
    Ok(body)
}

/// One picture: the location the delivery step chose, plus the end it holds.
fn image(reference: &MediaReference, role: &str) -> Value {
    json!({ "url": reference.as_location(), "role": role })
}

/// The body `/v1/video/status` reads: a polling request is a POST with the id
/// that `/v1/video/submit` returned, not a `GET` by id.
pub(crate) fn status_body(request_id: &str) -> Value {
    json!({ "requestId": request_id })
}
