//! One test per input mode, asserting the exact field names the Alibaba video
//! protocols publish, so a rename fails here instead of failing a live request.

use super::{
    inline, one_frame, submitted, two_frames, two_references, INLINE_FRAME, KEYFRAME_SYNTHESIS,
    PROMPT, PUBLIC_FRAME, VIDEO_SYNTHESIS,
};
use crate::ai::contracts::VideoTaskInput;

#[test]
fn text_to_video_carries_a_prompt_and_a_literal_size() {
    let (path, body) = submitted("wan2.6-t2v", VideoTaskInput::TextToVideo);
    assert_eq!(path, VIDEO_SYNTHESIS);
    assert_eq!(body["model"], "wan2.6-t2v");
    assert_eq!(body["input"]["prompt"], PROMPT);
    assert!(body["input"].get("media").is_none());
    assert!(body["input"].get("img_url").is_none());
    assert_eq!(body["parameters"]["size"], "1280*720");
    assert_eq!(body["parameters"]["duration"], 5);
    assert_eq!(body["parameters"]["prompt_extend"], true);
    assert!(body["parameters"].get("resolution").is_none());
}

#[test]
fn text_to_video_on_the_unified_protocol_asks_for_a_tier_and_a_frame() {
    let (path, body) = submitted("wan2.7-t2v", VideoTaskInput::TextToVideo);
    assert_eq!(path, VIDEO_SYNTHESIS);
    assert_eq!(body["parameters"]["resolution"], "720P");
    assert_eq!(body["parameters"]["ratio"], "16:9");
    assert!(body["parameters"].get("size").is_none());
}

#[test]
fn image_to_video_labels_the_frame_it_is_given() {
    let (path, body) = submitted("wan2.7-i2v", one_frame());
    assert_eq!(path, VIDEO_SYNTHESIS);
    assert_eq!(body["input"]["media"][0]["type"], "first_frame");
    assert_eq!(body["input"]["media"][0]["url"], PUBLIC_FRAME);
    assert_eq!(body["parameters"]["resolution"], "720P");
    // wan2.7-i2v documents no ratio: the frame it is given decides the aspect.
    assert!(body["parameters"].get("ratio").is_none());
}

#[test]
fn image_to_video_uses_img_url_on_the_legacy_protocol() {
    let task = VideoTaskInput::ImageToVideo {
        first_frame: inline(INLINE_FRAME),
    };
    let (path, body) = submitted("wan2.6-i2v", task);
    assert_eq!(path, VIDEO_SYNTHESIS);
    assert_eq!(body["input"]["img_url"], INLINE_FRAME);
    assert!(body["input"].get("media").is_none());
    assert_eq!(body["parameters"]["resolution"], "720P");
    assert!(body["parameters"].get("size").is_none());
}

#[test]
fn first_and_last_frame_travel_as_two_typed_media_entries() {
    let (path, body) = submitted("wan3.0-video", two_frames());
    assert_eq!(path, VIDEO_SYNTHESIS);
    assert_eq!(body["input"]["media"][0]["type"], "first_frame");
    assert_eq!(body["input"]["media"][0]["url"], PUBLIC_FRAME);
    assert_eq!(body["input"]["media"][1]["type"], "last_frame");
    assert_eq!(body["input"]["media"][1]["url"], INLINE_FRAME);
    assert_eq!(body["parameters"]["ratio"], "16:9");
}

#[test]
fn the_keyframe_models_post_their_two_fields_to_their_own_path() {
    let (path, body) = submitted("wan2.2-kf2v-flash", two_frames());
    assert_eq!(path, KEYFRAME_SYNTHESIS);
    assert_eq!(body["input"]["first_frame_url"], PUBLIC_FRAME);
    assert_eq!(body["input"]["last_frame_url"], INLINE_FRAME);
    assert!(body["input"].get("media").is_none());
    assert_eq!(body["parameters"]["resolution"], "720P");
}

#[test]
fn a_keyframe_model_takes_a_first_frame_alone() {
    let (path, body) = submitted("wanx2.1-kf2v-plus", one_frame());
    assert_eq!(path, KEYFRAME_SYNTHESIS);
    assert_eq!(body["input"]["first_frame_url"], PUBLIC_FRAME);
    assert!(body["input"].get("last_frame_url").is_none());
}

#[test]
fn reference_images_travel_as_typed_media_in_the_order_they_came() {
    let (path, body) = submitted("wan3.0-video", two_references());
    assert_eq!(path, VIDEO_SYNTHESIS);
    assert_eq!(body["input"]["media"][0]["type"], "reference_image");
    assert_eq!(body["input"]["media"][0]["url"], PUBLIC_FRAME);
    assert_eq!(body["input"]["media"][1]["type"], "reference_image");
    assert_eq!(body["input"]["media"][1]["url"], INLINE_FRAME);
}

#[test]
fn wan2_6_r2v_reads_its_references_from_reference_urls() {
    let (path, body) = submitted("wan2.6-r2v", two_references());
    assert_eq!(path, VIDEO_SYNTHESIS);
    assert_eq!(body["input"]["reference_urls"][0], PUBLIC_FRAME);
    assert_eq!(body["input"]["reference_urls"][1], INLINE_FRAME);
    assert!(body["input"].get("media").is_none());
    assert_eq!(body["parameters"]["size"], "1280*720");
}

#[test]
fn vace_names_its_reference_function_beside_its_pictures() {
    let (path, body) = submitted("wanx2.1-vace-plus", two_references());
    assert_eq!(path, VIDEO_SYNTHESIS);
    assert_eq!(body["input"]["function"], "image_reference");
    assert_eq!(body["input"]["ref_images_url"][0], PUBLIC_FRAME);
    assert_eq!(body["input"]["ref_images_url"][1], INLINE_FRAME);
}
