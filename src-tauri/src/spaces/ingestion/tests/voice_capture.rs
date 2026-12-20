use super::super::{contracts::CaptureContent, voice_capture::build_voice_inbox_capture_request};

#[test]
fn builds_inbox_capture_request_with_context_and_voice_tag() {
    let req = build_voice_inbox_capture_request(
        "Remember to benchmark hybrid recall latency. Compare against baseline.",
        Some("Safari"),
        1_766_270_400_000,
    )
    .expect("capture request");
    assert!(req.space_id.is_none());
    assert_eq!(
        req.title.as_deref(),
        Some("Remember to benchmark hybrid recall latency")
    );
    assert_eq!(req.tags, vec!["voice-note"]);
    match req.content {
        CaptureContent::Note { text, markdown } => {
            assert!(markdown);
            assert!(text.contains("Remember to benchmark hybrid recall latency."));
            assert!(text.contains("From Safari"));
        }
        _ => panic!("expected Note capture content"),
    }
}

#[test]
fn rejects_blank_voice_transcript() {
    assert!(build_voice_inbox_capture_request("   \n\t ", None, 0).is_err());
}
