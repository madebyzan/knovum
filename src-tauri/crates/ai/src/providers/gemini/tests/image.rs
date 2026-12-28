use crate::contracts::{ImageAspectRatio, ImageGenerationInput, MediaReference};
use crate::providers::gemini::image::generate_content_payload;

fn pixels(label: &str) -> MediaReference {
    MediaReference::DataUri {
        uri: format!("data:image/png;base64,{label}"),
    }
}

fn request(
    prompt: &str,
    aspect_ratio: Option<ImageAspectRatio>,
    references: Vec<MediaReference>,
) -> ImageGenerationInput {
    ImageGenerationInput {
        prompt: prompt.to_string(),
        aspect_ratio,
        resolution: None,
        quality: None,
        references,
    }
}

fn parts(payload: &serde_json::Value) -> &Vec<serde_json::Value> {
    payload["contents"][0]["parts"].as_array().expect("parts")
}

#[test]
fn a_prompt_alone_carries_the_frame_it_asked_for() {
    let payload = generate_content_payload(&request(
        "a fogbound pier",
        Some(ImageAspectRatio::Vertical),
        Vec::new(),
    ));
    assert_eq!(payload["contents"][0]["role"], "user");
    assert_eq!(
        payload["contents"][0]["parts"][0]["text"],
        "a fogbound pier"
    );
    assert_eq!(
        payload["generationConfig"]["responseModalities"][0],
        "IMAGE"
    );
    assert_eq!(
        payload["generationConfig"]["imageConfig"]["aspectRatio"],
        "9:16"
    );
    assert_eq!(parts(&payload).len(), 1);
}

#[test]
fn an_undelivered_frame_leaves_the_picture_to_decide_it() {
    let payload = generate_content_payload(&request("make it dusk", None, vec![pixels("AAAA")]));
    assert!(
        payload["generationConfig"].get("imageConfig").is_none(),
        "an edit keeps the frame of the picture it is changing"
    );
}

#[test]
fn an_inline_reference_travels_as_bare_base64() {
    let payload = generate_content_payload(&request("recolour it", None, vec![pixels("AAAA")]));
    let part = &parts(&payload)[1];
    assert_eq!(part["inlineData"]["data"], "AAAA");
    assert_eq!(part["inlineData"]["mimeType"], "image/png");
    assert!(part.get("fileData").is_none());
}

#[test]
fn a_published_reference_travels_as_the_uri_gemini_fetches() {
    let payload = generate_content_payload(&request(
        "recolour it",
        None,
        vec![MediaReference::PublicUrl {
            url: "https://objects.example/space/a.png".to_string(),
        }],
    ));
    let part = &parts(&payload)[1];
    assert_eq!(
        part["fileData"]["fileUri"],
        "https://objects.example/space/a.png"
    );
    assert_eq!(part["fileData"]["mimeType"], "image/png");
    assert!(part.get("inlineData").is_none());
}

#[test]
fn every_reference_gets_a_part_in_order() {
    let payload = generate_content_payload(&request(
        "one room, three angles",
        None,
        vec![pixels("AAAB"), pixels("AABB"), pixels("ABBB")],
    ));
    let carried = parts(&payload)
        .iter()
        .skip(1)
        .map(|part| {
            part["inlineData"]["data"]
                .as_str()
                .unwrap_or_default()
                .to_string()
        })
        .collect::<Vec<_>>();
    assert_eq!(carried, ["AAAB", "AABB", "ABBB"]);
}
