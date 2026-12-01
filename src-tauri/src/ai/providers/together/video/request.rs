//! The Together video request body: which field each picture and each number
//! belongs in.
//!
//! The mode, the frame and the length have already been checked against the
//! model's catalogued spec, and every picture has already been delivered in a
//! form this endpoint reads, so this module only names fields.

use serde_json::{json, Value};

use crate::ai::contracts::{
    MediaReference, VideoAspectRatio, VideoGenerationInput, VideoTaskInput,
};

/// `media.frame_images[].frame` names where a picture sits in the clip. Left out,
/// the endpoint guesses from the list's length, which is a different request.
const FIRST: &str = "first";
const LAST: &str = "last";

pub(crate) fn submission_payload(model: &str, req: &VideoGenerationInput) -> Value {
    let mut body = json!({
        "model": model,
        "prompt": req.prompt,
        // This API publishes `seconds` as a string.
        "seconds": req.duration_seconds.to_string(),
    });
    for (field, value) in size_fields(model, req.aspect_ratio) {
        body[field] = value;
    }
    // Media inputs live inside one `media` object; the SDKs reject them at the
    // top level, and a picture that is not an end of the clip goes in
    // `reference_images` whole rather than one of its items standing in for it.
    let media = match &req.task {
        VideoTaskInput::TextToVideo => None,
        VideoTaskInput::ImageToVideo { first_frame } => {
            Some(json!({ "frame_images": [keyframe(first_frame, FIRST)] }))
        }
        VideoTaskInput::FirstLastFrame {
            first_frame,
            last_frame,
        } => Some(json!({
            "frame_images": [keyframe(first_frame, FIRST), keyframe(last_frame, LAST)],
        })),
        VideoTaskInput::ReferenceImages { images } => Some(json!({
            "reference_images": images
                .iter()
                .map(MediaReference::as_location)
                .collect::<Vec<&str>>(),
        })),
    };
    if let Some(media) = media {
        body["media"] = media;
    }
    body
}

/// One keyframe, labelled with the end it holds.
fn keyframe(reference: &MediaReference, frame: &str) -> Value {
    json!({ "input_image": reference.as_location(), "frame": frame })
}

/// How a model is told its shape. These are field names, not limits: which
/// frames, lengths and picture counts a model accepts is the catalog's answer,
/// and every request reaching here has already passed that check.
fn size_fields(model: &str, aspect_ratio: VideoAspectRatio) -> Vec<(&'static str, Value)> {
    // The Wan 2.7 line rejects `width`/`height` outright and reads `ratio`
    // instead. `resolution` stays unset: the contract carries a frame rather
    // than a pixel budget, so the vendor's documented default applies.
    if model.starts_with("Wan-AI/wan2.7") {
        return vec![("ratio", json!(aspect_ratio.as_str()))];
    }
    // Seedance 2.5 accepts no frame field at all; its shape follows the picture
    // it is given, or its own default when it is given none.
    if model.starts_with("ByteDance/Seedance-2.5") {
        return Vec::new();
    }
    let (width, height) = pixels(aspect_ratio);
    vec![("width", json!(width)), ("height", json!(height))]
}

/// The 720-class pixel pair for each frame the product offers; the API asks for
/// multiples of eight.
fn pixels(aspect_ratio: VideoAspectRatio) -> (u16, u16) {
    match aspect_ratio {
        VideoAspectRatio::Widescreen => (1280, 720),
        VideoAspectRatio::Vertical => (720, 1280),
        VideoAspectRatio::Square => (960, 960),
    }
}
