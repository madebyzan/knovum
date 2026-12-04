//! The QianwenAI image adapter: proof that the mirror reads the shared DashScope
//! image protocol instead of a second copy of it, and that a submission carries a
//! host-free path its own gateway root can be prefixed to.

use crate::ai::contracts::{ImageAspectRatio, ImageGenerationInput, MediaReference};
use crate::ai::providers::dashscope::{
    image_protocol::create_image_request, image_request::ImageSubmission,
};

const CRANE: &str = "a paper crane at dawn";
const LEGACY_PROMPT_PATH: &str = "services/aigc/text2image/image-synthesis";
const EDIT_TASK_PATH: &str = "services/aigc/image-generation/generation";
const SYNCHRONOUS_PATH: &str = "services/aigc/multimodal-generation/generation";
const EDITOR_TASK_PATH: &str = "services/aigc/image2image/image-synthesis";

fn published(url: &str) -> MediaReference {
    MediaReference::PublicUrl {
        url: url.to_owned(),
    }
}

fn mirror_request(references: Vec<MediaReference>) -> ImageGenerationInput {
    ImageGenerationInput {
        prompt: CRANE.to_owned(),
        aspect_ratio: Some(ImageAspectRatio::Widescreen),
        references,
    }
}

/// The submission the mirror reads from the shared table for one model.
fn posted(model: &str, references: Vec<MediaReference>) -> ImageSubmission {
    let submission = create_image_request(model, &mirror_request(references))
        .expect("a request the mirrored protocol documents");
    // The gateway root is the round trip's, so a submission is host-free.
    assert!(
        !submission.path.contains("://"),
        "{} posts an absolute path",
        submission.path
    );
    submission
}

#[test]
fn the_mirror_sends_a_legacy_prompt_to_the_task_path_it_mirrors() {
    let submission = posted("wanx2.0-t2i-turbo", Vec::new());
    assert_eq!(submission.path, LEGACY_PROMPT_PATH);
    assert!(submission.async_header);
    assert_eq!(submission.body["input"]["prompt"], CRANE);
    assert_eq!(submission.body["parameters"]["size"], "1440*810");
}

#[test]
fn the_mirror_sends_an_edit_to_the_generation_task_of_the_models_that_have_one() {
    let pictures = vec![
        published("https://cdn.example/a.png"),
        MediaReference::DataUri {
            uri: "data:image/png;base64,QUJD".to_owned(),
        },
    ];
    let submission = posted("wan2.7-image-pro", pictures);
    assert_eq!(submission.path, EDIT_TASK_PATH);
    assert!(submission.async_header);
    let content = &submission.body["input"]["messages"][0]["content"];
    assert_eq!(content[0]["image"], "https://cdn.example/a.png");
    assert_eq!(content[1]["image"], "data:image/png;base64,QUJD");
    assert_eq!(content[2]["text"], CRANE);
}

#[test]
fn the_mirror_sends_a_model_without_an_edit_task_to_the_synchronous_read() {
    let submission = posted(
        "qwen-image-2.0-pro",
        vec![published("https://cdn.example/a.png")],
    );
    assert_eq!(submission.path, SYNCHRONOUS_PATH);
    assert!(!submission.async_header);
}

#[test]
fn the_mirror_sends_a_legacy_editor_to_the_image_to_image_task() {
    let submission = posted(
        "wanx2.1-imageedit",
        vec![published("https://cdn.example/a.png")],
    );
    assert_eq!(submission.path, EDITOR_TASK_PATH);
    assert!(submission.async_header);
    assert_eq!(
        submission.body["input"]["base_image_url"],
        "https://cdn.example/a.png"
    );

    let prompt_only = create_image_request("wan2.5-i2i-preview", &mirror_request(Vec::new()))
        .expect_err("the editor mirrors no prompt-only call");
    assert_eq!(
        prompt_only.code,
        crate::foundation::app_error::AppErrorCode::CapabilityNotSupported
    );
}
