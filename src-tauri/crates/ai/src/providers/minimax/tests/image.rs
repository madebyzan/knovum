use crate::contracts::{ImageAspectRatio, ImageGenerationInput, MediaReference};

use super::create_request;

#[test]
fn a_prompt_alone_asks_for_the_requested_frame() {
    let body = create_request("image-01", &request(&[])).expect("a prompt is a text-to-image task");
    assert_eq!(body["model"], "image-01");
    assert_eq!(body["prompt"], "a lighthouse at dawn");
    assert_eq!(body["aspect_ratio"], "16:9");
    assert_eq!(body["response_format"], "url");
    assert!(body.get("subject_reference").is_none(), "{body}");
}

#[test]
fn one_reference_is_the_character_subject_field() {
    let body = create_request("image-01-live", &request(&[location("subject")]))
        .expect("image-01 takes a subject reference");
    assert_eq!(body["subject_reference"]["type"], "character");
    assert_eq!(
        body["subject_reference"]["image_file"],
        "https://storage.test/subject.png"
    );
}

#[test]
fn a_second_reference_is_refused_rather_than_dropped() {
    let error = create_request("image-01", &request(&[location("a"), location("b")]))
        .expect_err("the API documents one subject holding one picture");
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::CapabilityNotSupported
    );
}

#[test]
fn no_requested_frame_leaves_the_picture_to_decide_it() {
    let mut request = request(&[location("subject")]);
    request.aspect_ratio = None;
    let body = create_request("image-01", &request).expect("a picture keeps its own frame");
    assert!(body.get("aspect_ratio").is_none(), "{body}");
}

fn request(references: &[MediaReference]) -> ImageGenerationInput {
    ImageGenerationInput {
        prompt: "a lighthouse at dawn".to_string(),
        aspect_ratio: Some(ImageAspectRatio::Widescreen),
        references: references.to_vec(),
    }
}

fn location(name: &str) -> MediaReference {
    MediaReference::PublicUrl {
        url: format!("https://storage.test/{name}.png"),
    }
}
