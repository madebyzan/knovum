use crate::contracts::{ImageAspectRatio, ImageGenerationInput, MediaReference};

use super::create_request;

#[test]
fn a_prompt_alone_asks_the_generations_path() {
    let (path, body) =
        create_request("kling-v3", &request(&[])).expect("a prompt is a text-to-image request");
    assert_eq!(path, "generations");
    assert_eq!(body["model_name"], "kling-v3");
    assert_eq!(body["prompt"], "a lighthouse at dawn");
    assert_eq!(body["aspect_ratio"], "3:2");
    assert_eq!(body["n"], 1);
    assert!(body.get("image").is_none(), "{body}");
}

#[test]
fn one_picture_is_the_image_field() {
    let (path, body) =
        create_request("kling-v2-1", &request(&[picture("subject")])).expect("one picture fits");
    assert_eq!(path, "generations");
    assert_eq!(body["image"], "https://storage.test/subject.png");
}

#[test]
fn a_second_picture_is_refused_rather_than_dropped() {
    let error = create_request("kling-v3", &request(&[picture("a"), picture("b")]))
        .expect_err("generations publishes one picture field");
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::CapabilityNotSupported
    );
}

#[test]
fn omni_models_send_an_image_list_and_name_every_position() {
    let (path, body) = create_request("kling-image-o1", &request(&[picture("a"), picture("b")]))
        .expect("omni-image takes several pictures");
    assert_eq!(path, "omni-image");
    assert_eq!(body["image_list"][0]["image"], "https://storage.test/a.png");
    assert_eq!(body["image_list"][1]["image"], "https://storage.test/b.png");
    assert_eq!(body["result_type"], "single");
    assert_eq!(
        body["prompt"],
        "In <<<image_1>>>, <<<image_2>>>, a lighthouse at dawn"
    );
}

#[test]
fn no_requested_frame_leaves_the_picture_to_decide_it() {
    let mut request = request(&[picture("subject")]);
    request.aspect_ratio = None;
    let (_, body) = create_request("kling-v3", &request).expect("a picture keeps its own frame");
    assert!(body.get("aspect_ratio").is_none(), "{body}");
}

fn request(references: &[MediaReference]) -> ImageGenerationInput {
    ImageGenerationInput {
        prompt: "a lighthouse at dawn".to_string(),
        aspect_ratio: Some(ImageAspectRatio::Landscape),
        references: references.to_vec(),
    }
}

fn picture(name: &str) -> MediaReference {
    MediaReference::PublicUrl {
        url: format!("https://storage.test/{name}.png"),
    }
}
