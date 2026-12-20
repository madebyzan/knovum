use super::*;

#[test]
fn every_supported_ratio_maps_to_a_size_within_the_api_limits() {
    for ratio in ImageAspectRatio::ALL {
        let size = size_for_ratio(ratio);
        let (width, height) = size.split_once('x').expect("WxH size");
        let (width, height) = (
            width.parse::<u32>().expect("width"),
            height.parse::<u32>().expect("height"),
        );
        let ratio = ratio.as_str();
        assert!((512..=2048).contains(&width), "{ratio} -> {size}");
        assert!((512..=2048).contains(&height), "{ratio} -> {size}");
        assert!(width * height <= 1024 * 1024, "{ratio} -> {size}");
    }
}

#[test]
fn a_completed_response_exposes_the_temporary_image_url() {
    let parsed: ImageResponse = serde_json::from_value(json!({
        "id": "4-WandImage-a786",
        "created": 1785125529,
        "data": [{ "url": "https://aigc-image.cos.myqcloud.com/x/result.png", "revised_prompt": "rewritten" }],
    }))
    .expect("valid image payload");
    assert_eq!(
        parsed.data[0].url.as_deref(),
        Some("https://aigc-image.cos.myqcloud.com/x/result.png")
    );
    assert_eq!(parsed.data[0].revised_prompt.as_deref(), Some("rewritten"));
}

#[test]
fn an_empty_data_list_deserializes_so_the_caller_can_reject_it() {
    let parsed: ImageResponse = serde_json::from_value(json!({ "data": [] })).expect("empty data");
    assert!(parsed.data.is_empty());
    let missing: ImageResponse = serde_json::from_value(json!({})).expect("absent data");
    assert!(missing.data.is_empty());
}

#[test]
fn v35_uses_chat_shaped_endpoint_and_allows_frameless_reference_edit() {
    let req = ImageGenerationInput {
        prompt: "restyle".into(),
        aspect_ratio: None,
        references: vec![MediaReference::DataUri {
            uri: "data:image/png;base64,AAA".into(),
        }],
    };
    let (path, body) = build_request("hy-image-v3.5-preview", &req).expect("v35 request");
    assert_eq!(path, "/wand/hunyuan-image/v35-generation");
    assert!(body.get("size").is_none());
    assert_eq!(body["messages"][0]["content"][0]["type"], "image_url");
    assert_eq!(
        body["messages"][0]["content"][0]["image_url"]["url"],
        "data:image/png;base64,AAA"
    );
    assert_eq!(body["messages"][0]["content"][1]["text"], "restyle");
}
