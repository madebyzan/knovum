//! The Ark video task body: one flat `content[]` list in which every picture
//! states the part it plays.
//!
//! `image_url.url` takes an https URL, a `data:image/...;base64,` URI or an
//! `asset://` id, so a delivered reference goes in exactly as it arrived, and the
//! mode, the frame and the length have already been checked against the model's
//! catalogued spec. Roles are the only thing that distinguishes a first frame
//! from a reference, so each one is named rather than implied by position.

use serde_json::{json, Value};

use crate::ai::contracts::{MediaReference, VideoGenerationInput, VideoInputMode, VideoTaskInput};

const FIRST_FRAME: &str = "first_frame";
const LAST_FRAME: &str = "last_frame";
const REFERENCE_IMAGE: &str = "reference_image";

pub(super) fn task_payload(model: &str, req: &VideoGenerationInput) -> Value {
    let mut content = vec![json!({ "type": "text", "text": req.prompt })];
    match &req.task {
        // Nothing to place: the prompt describes the whole clip.
        VideoTaskInput::TextToVideo => {}
        VideoTaskInput::ImageToVideo { first_frame } => {
            content.push(content_image(first_frame, FIRST_FRAME));
        }
        // Both ends are labelled. An unlabelled pair would read as two
        // references, which is a different request.
        VideoTaskInput::FirstLastFrame {
            first_frame,
            last_frame,
        } => {
            content.push(content_image(first_frame, FIRST_FRAME));
            content.push(content_image(last_frame, LAST_FRAME));
        }
        VideoTaskInput::ReferenceImages { images } => content.extend(
            images
                .iter()
                .map(|reference| content_image(reference, REFERENCE_IMAGE)),
        ),
    }

    let mut body = json!({
        "model": model,
        "content": content,
        // Whole seconds, inside the span the catalog published for this model.
        "duration": req.duration_seconds,
    });
    // A pinned frame already is the canvas, and the Seedance 2.5 series accepts
    // no `ratio` at all beside `first_frame`/`last_frame`; it derives the shape
    // from the picture. Only a frameless request has to state one.
    if matches!(
        req.task.mode(),
        VideoInputMode::TextToVideo | VideoInputMode::ReferenceImages
    ) {
        body["ratio"] = json!(req.aspect_ratio.as_str());
    }
    body
}

/// One picture: Ark wants the role beside the URL, not encoded in it.
fn content_image(reference: &MediaReference, role: &str) -> Value {
    json!({
        "type": "image_url",
        "role": role,
        "image_url": { "url": reference.as_location() },
    })
}
