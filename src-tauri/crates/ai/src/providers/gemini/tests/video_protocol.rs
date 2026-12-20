//! What an interaction resource means: the id a background submit hands back,
//! the clip in its steps, and the status names that end a run.

use serde_json::json;

use super::{clip_of, reason_of, resource_from, status_of};
use crate::providers::gemini::video::interaction_url;

#[test]
fn a_completed_interaction_returns_the_clip_from_its_steps() {
    // The clip is the video entry of `steps[].content[]` (§6.10). A text step
    // beside it is not the answer, and `interaction.output_video` is SDK-only.
    assert_eq!(
        clip_of(json!({
            "status": "completed",
            "steps": [{ "content": [
                { "type": "text", "text": "here it is" },
                { "type": "video", "mime_type": "video/mp4", "data": "AAAA" },
            ] }],
        })),
        "data:video/mp4;base64,AAAA"
    );
    // A URI step travels to the download, which adds the API key.
    assert_eq!(
        clip_of(json!({
            "status": "completed",
            "steps": [{ "content": [{
                "type": "video",
                "uri": "https://generativelanguage.googleapis.com/v1beta/files/v1_9?alt=media",
            }] }],
        })),
        "https://generativelanguage.googleapis.com/v1beta/files/v1_9?alt=media"
    );
    assert_eq!(
        status_of(json!({ "status": "completed", "steps": [] }))
            .expect_err("a completed interaction with no clip answered nothing")
            .code,
        knovum_foundation_core::app_error::AppErrorCode::InvalidResponse
    );
}

#[test]
fn a_stopped_interaction_reports_the_vendor_message() {
    assert_eq!(
        reason_of(json!({
            "status": "failed",
            "error": { "message": "Permission denied on resource project knovum" },
        })),
        "Permission denied on resource project knovum"
    );
    // A status the guide never names, beside an error envelope, is still a run
    // the API is not going to finish.
    assert_eq!(
        reason_of(json!({ "error": { "message": "Model is shut down" } })),
        "Model is shut down"
    );
}

#[test]
fn an_unfinished_interaction_is_still_processing() {
    for resource in [json!({ "status": "in_progress" }), json!({})] {
        assert!(
            matches!(
                status_of(resource).expect("status"),
                crate::contracts::VideoGenerationStatus::Processing { .. }
            ),
            "only a completed interaction ends a run"
        );
    }
}

#[test]
fn a_background_submit_answers_with_the_id_to_poll() {
    assert_eq!(
        resource_from(json!({ "id": "v1_9f-2.a" }))
            .handle()
            .expect("id"),
        "v1_9f-2.a"
    );
    assert_eq!(
        resource_from(json!({}))
            .handle()
            .expect_err("nothing to poll")
            .code,
        knovum_foundation_core::app_error::AppErrorCode::InvalidResponse
    );
}

#[test]
fn interaction_ids_cannot_change_request_authority_or_escape_the_api_path() {
    let too_long = format!("v1_{}", "x".repeat(4096));
    for id in [
        "",
        "https://attacker.example/collect",
        "//attacker.example/collect",
        "/interactions/v1_1",
        "models/veo-3.1-generate-001/operations/job-1",
        "../collect",
        "v1_1/../../collect",
        "v1_1?key=other",
        "v1_1#fragment",
        "v1_1\\collect",
        "v1%2e%2e",
        "v1 1",
        ".",
        "..",
        &too_long,
    ] {
        assert!(
            interaction_url("https://generativelanguage.googleapis.com/v1beta", id).is_err(),
            "{id}"
        );
    }
    assert_eq!(
        interaction_url(
            "https://generativelanguage.googleapis.com/v1beta",
            "v1_9f2a"
        )
        .expect("id")
        .as_str(),
        "https://generativelanguage.googleapis.com/v1beta/interactions/v1_9f2a"
    );
}
