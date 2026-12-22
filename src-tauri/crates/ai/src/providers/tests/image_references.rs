use super::build_request;
use crate::{contracts::ImageAspectRatio, registry::ReferenceApi};

#[test]
fn siliconflow_serializes_one_to_three_reference_images() {
    let (path, single) = build_request(
        ReferenceApi::SiliconFlow,
        "Qwen/Qwen-Image-Edit",
        "siliconflow",
        &["data:image/png;base64,AAA"],
        Some(ImageAspectRatio::Square),
        "edit",
    )
    .expect("single reference");
    assert_eq!(path, "images/generations");
    assert_eq!(single["image"], "data:image/png;base64,AAA");
    assert!(single.get("image2").is_none());
    assert!(single.get("image3").is_none());
    assert_eq!(single["image_size"], "1024x1024");

    let (_, multi) = build_request(
        ReferenceApi::SiliconFlow,
        "Qwen/Qwen-Image-Edit-2509",
        "siliconflow",
        &[
            "data:image/png;base64,AAA",
            "data:image/png;base64,BBB",
            "data:image/png;base64,CCC",
        ],
        None,
        "combine",
    )
    .expect("three references");
    assert_eq!(multi["image"], "data:image/png;base64,AAA");
    assert_eq!(multi["image2"], "data:image/png;base64,BBB");
    assert_eq!(multi["image3"], "data:image/png;base64,CCC");
    assert!(multi.get("image_size").is_none());
}

#[test]
fn siliconflow_rejects_empty_or_more_than_three_references() {
    assert!(build_request(
        ReferenceApi::SiliconFlow,
        "Qwen/Qwen-Image-Edit-2509",
        "siliconflow",
        &[],
        None,
        "edit",
    )
    .is_err());
    assert!(build_request(
        ReferenceApi::SiliconFlow,
        "Qwen/Qwen-Image-Edit-2509",
        "siliconflow",
        &["a", "b", "c", "d"],
        None,
        "edit",
    )
    .is_err());
}
