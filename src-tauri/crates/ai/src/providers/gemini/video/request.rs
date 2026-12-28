//! The Omni request body: the intent the person expressed, in the field names
//! the Interactions API reads.
//!
//! `ai::capabilities::video` has already checked the mode, the frame and the
//! length against the model's catalogued spec, and
//! `ai::providers::reference_delivery` has already put every picture in the
//! inline form this adapter declared. Nothing here re-checks the request against
//! the catalog, re-orders, resizes or drops any of it: there is no
//! `instances[]`/`parameters[]` at all (§6.5), so each part of the intent goes
//! into the one field that names it. What is checked is the narrower thing the
//! API itself publishes - two frames, and a shorter window for an interpolated
//! clip - because a request Google cannot express is refused rather than sent as
//! a different one.

use serde_json::{json, Value};

use crate::contracts::{
    MediaReference, VideoAspectRatio, VideoGenerationInput, VideoInputMode, VideoTaskInput,
};
use knovum_foundation::app_error::{AppError, AppResult};

/// A Space renders its references as PNG, and every picture block says so.
const PIXELS_MIME_TYPE: &str = "image/png";

/// §6.6 lists `360p`, `720p`, `1080p`, and `4k`. Defaults to `720p` when the request leaves
/// resolution unspecified.
const DEFAULT_VIDEO_RESOLUTION: &str = "720p";

/// §6.7: an interpolated clip runs 3-10 s, and longer than that is an invalid
/// argument rather than something to trim the request down to.
const INTERPOLATION_SECONDS: std::ops::RangeInclusive<u16> = 3..=10;

pub fn submission_payload(model: &str, req: &VideoGenerationInput) -> AppResult<Value> {
    let aspect_ratio = match req.aspect_ratio {
        // §6.6 publishes two frames for a clip. A square is what an image
        // model takes; asking the video API for one would be refused, so the
        // request is refused here instead of being sent as something else.
        VideoAspectRatio::Widescreen | VideoAspectRatio::Vertical => req.aspect_ratio.as_str(),
        VideoAspectRatio::Square
        | VideoAspectRatio::Standard
        | VideoAspectRatio::ClassicPortrait => {
            return Err(AppError::capability_not_supported(
                model,
                &format!("generating a {} video", req.aspect_ratio.as_str()),
            ))
        }
    };

    let mut blocks = vec![json!({ "type": "text", "text": req.prompt })];
    for reference in req.task.media() {
        blocks.push(image_block(reference));
    }

    Ok(json!({
        "model": model,
        "input": blocks,
        "response_format": {
            "type": "video",
            "aspect_ratio": aspect_ratio,
            "resolution": req
                .resolution
                .as_deref()
                .map(str::to_ascii_lowercase)
                .unwrap_or_else(|| DEFAULT_VIDEO_RESOLUTION.to_owned()),
            // Whole seconds. §6.7 writes the range as `"3s"`-`"15s"` in prose;
            // the field itself carries the number, and the catalog is what
            // keeps it a length the model has.
            "duration": req.duration_seconds,
            // The clip comes back in the interaction, which is the one form
            // every step of this adapter reads (§6.10).
            "delivery": "inline",
        },
        "generation_config": {
            // Named from the mode rather than left to the default, which §6.3
            // says infers the task from the prompt.
            "video_config": { "task": task(model, req)? }
        },
        // `background` is what makes this a run Knovum polls by id instead of
        // one request held open (§6.4). `store` is the guide's control over the
        // state Google keeps for the interaction: the clip is persisted as a
        // Space asset, so the product asks for no vendor-side history of it.
        "background": true,
        "store": false,
    }))
}

/// The task the API is told to perform. Every mode the product catalogues for
/// this model has one; a mode the API cannot express is refused with the words
/// the mode is named by, never sent as a different request.
fn task(model: &str, req: &VideoGenerationInput) -> AppResult<&'static str> {
    Ok(match &req.task {
        VideoTaskInput::TextToVideo => "text_to_video",
        VideoTaskInput::ImageToVideo { .. } => "image_to_video",
        // Interpolation is the same task with both ends of the clip pinned, and
        // the shorter window is what makes it a distinct capability.
        VideoTaskInput::FirstLastFrame { .. } => {
            if !INTERPOLATION_SECONDS.contains(&req.duration_seconds) {
                return Err(AppError::capability_not_supported(
                    model,
                    VideoInputMode::FirstLastFrame.label(),
                ));
            }
            "image_to_video"
        }
        VideoTaskInput::ReferenceImages { .. } => "reference_to_video",
    })
}

/// A picture as an image content block: base64 in `data`, or the location in
/// `uri` when delivery published one instead (§6.5). Both forms keep the picture;
/// neither is dropped.
fn image_block(reference: &MediaReference) -> Value {
    match reference.base64_payload() {
        Some(pixels) => json!({
            "type": "image",
            "data": pixels,
            "mime_type": PIXELS_MIME_TYPE,
        }),
        None => json!({
            "type": "image",
            "uri": reference.as_location(),
            "mime_type": PIXELS_MIME_TYPE,
        }),
    }
}
