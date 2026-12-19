//! The wire facts both Alibaba adapters are held to: one API root, one image
//! size mapping, and the video field names per input mode. Where an image or a
//! video request posts lives with its own protocol table.

mod image_protocol;
mod video;
mod video_protocol;

use super::{endpoint, image::request::image_size};
use crate::ai::contracts::{
    ImageAspectRatio, ImageGenerationInput, MediaReference, VideoAspectRatio, VideoGenerationInput,
    VideoTaskInput,
};
use crate::ai::providers::dashscope::image::protocol::create_image_request;
use crate::ai::providers::dashscope::image::request::ImageSubmission;
use crate::ai::providers::dashscope::protocol::create_wan_request;
use crate::foundation::app_error::AppError;

const PROMPT: &str = "a lantern drifting over still water";
const PUBLIC_FRAME: &str = "https://cdn.example/first.png";
const INLINE_FRAME: &str = "data:image/png;base64,c2Vjb25k";
const VIDEO_SYNTHESIS: &str = "services/aigc/video-generation/video-synthesis";
const KEYFRAME_SYNTHESIS: &str = "services/aigc/image2video/video-synthesis";
const MULTIMODAL_GENERATION: &str = "services/aigc/multimodal-generation/generation";
const IMAGE_GENERATION: &str = "services/aigc/image-generation/generation";
const TEXT_TO_IMAGE_SYNTHESIS: &str = "services/aigc/text2image/image-synthesis";
const IMAGE_TO_IMAGE_SYNTHESIS: &str = "services/aigc/image2image/image-synthesis";

fn published(url: &str) -> MediaReference {
    MediaReference::PublicUrl {
        url: url.to_owned(),
    }
}

fn inline(uri: &str) -> MediaReference {
    MediaReference::DataUri {
        uri: uri.to_owned(),
    }
}

fn request(task: VideoTaskInput<MediaReference>) -> VideoGenerationInput {
    VideoGenerationInput {
        prompt: PROMPT.to_owned(),
        aspect_ratio: VideoAspectRatio::Widescreen,
        duration_seconds: 5,
        task,
    }
}

/// The path and body one model and one input mode produce.
fn submitted(
    model: &str,
    task: VideoTaskInput<MediaReference>,
) -> (&'static str, serde_json::Value) {
    let input = request(task);
    let submission = create_wan_request(model, &input).expect("a request the protocol documents");
    let body = serde_json::to_value(&submission.request).expect("request serializes");
    (submission.path, body)
}

/// The refusal for a mode the model's protocol has no field for.
fn refused(model: &str, task: VideoTaskInput<MediaReference>) -> AppError {
    let input = request(task);
    create_wan_request(model, &input).expect_err("a mode with no documented field")
}

fn two_frames() -> VideoTaskInput<MediaReference> {
    VideoTaskInput::FirstLastFrame {
        first_frame: published(PUBLIC_FRAME),
        last_frame: inline(INLINE_FRAME),
    }
}

fn two_references() -> VideoTaskInput<MediaReference> {
    VideoTaskInput::ReferenceImages {
        images: vec![published(PUBLIC_FRAME), inline(INLINE_FRAME)],
    }
}

fn one_frame() -> VideoTaskInput<MediaReference> {
    VideoTaskInput::ImageToVideo {
        first_frame: published(PUBLIC_FRAME),
    }
}

#[test]
fn all_dashscope_adapters_share_the_same_api_endpoint() {
    assert_eq!(
        endpoint("https://dashscope.aliyuncs.com/api/v1/"),
        "https://dashscope.aliyuncs.com/api/v1"
    );
    assert_eq!(
        endpoint("https://dashscope.aliyuncs.com/compatible-mode/v1"),
        "https://dashscope.aliyuncs.com/api/v1"
    );
}

/// The image submission one model, one frame and one picture set produce.
fn image(
    model: &str,
    aspect_ratio: Option<ImageAspectRatio>,
    references: Vec<MediaReference>,
) -> ImageSubmission {
    let request = ImageGenerationInput {
        prompt: PROMPT.to_owned(),
        aspect_ratio,
        references,
    };
    create_image_request(model, &request).expect("a request the protocol documents")
}

/// The refusal for an image request the model's protocol cannot answer.
fn image_refused(
    model: &str,
    aspect_ratio: Option<ImageAspectRatio>,
    references: Vec<MediaReference>,
) -> AppError {
    let request = ImageGenerationInput {
        prompt: PROMPT.to_owned(),
        aspect_ratio,
        references,
    };
    create_image_request(model, &request).expect_err("a mode with no documented field")
}

fn two_pictures() -> Vec<MediaReference> {
    vec![published(PUBLIC_FRAME), inline(INLINE_FRAME)]
}

#[test]
fn the_size_mapping_keeps_the_frame_the_request_asked_for() {
    assert_eq!(image_size(ImageAspectRatio::Square), "1328*1328");
    assert_eq!(image_size(ImageAspectRatio::Landscape), "1536*1024");
    assert_eq!(image_size(ImageAspectRatio::Portrait), "1024*1536");
    assert_eq!(image_size(ImageAspectRatio::Widescreen), "1920*1080");
    assert_eq!(image_size(ImageAspectRatio::Vertical), "1080*1920");
}
